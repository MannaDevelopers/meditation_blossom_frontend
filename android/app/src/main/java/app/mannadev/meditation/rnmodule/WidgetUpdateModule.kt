package app.mannadev.meditation.rnmodule

import android.content.ClipData
import android.content.ClipboardManager
import android.net.Uri
import androidx.annotation.Keep
import app.mannadev.meditation.analytics.AnalyticsHelper
import app.mannadev.meditation.analytics.CrashlyticsHelper
import app.mannadev.meditation.analytics.SermonEventSource
import app.mannadev.meditation.di.getRNModuleDependencies
import app.mannadev.meditation.dto.QtDto
import app.mannadev.meditation.dto.SermonDto
import app.mannadev.meditation.dto.WidgetDesignDto
import app.mannadev.meditation.specs.NativeWidgetUpdateModuleSpec
import app.mannadev.meditation.widget.WidgetPinHelper
import app.mannadev.meditation.widget.WidgetPinResultReceiver
import app.mannadev.meditation.widget.diagnostics.WidgetDiagnostics
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.common.LifecycleState
import com.facebook.react.modules.core.DeviceEventManagerModule
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import timber.log.Timber
import java.io.File
import java.io.FileOutputStream
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean

@Keep
class WidgetUpdateModule(reactContext: ReactApplicationContext) :
    NativeWidgetUpdateModuleSpec(reactContext) {
    companion object {
        val json: Json by lazy {
            Json {
                ignoreUnknownKeys = true
            }
        }

        const val NAME = "WidgetUpdateModule"
        // [ISSUE-356] 위젯 추가 성공 콜백을 JS에 알리는 이벤트. JS: src/components/WidgetInstallProvider.tsx
        const val EVENT_WIDGET_PINNED = "ON_WIDGET_PINNED"
        private const val TAG = "WidgetUpdateModule"
        private val log = Timber.tag(TAG)
    }

    private lateinit var moduleScope: CoroutineScope

    val moduleDependencies by lazy { getRNModuleDependencies(context = reactApplicationContext) }


    override fun getName(): String = NAME

    override fun initialize() {
        super.initialize()
        moduleScope = CoroutineScope(Dispatchers.Main + SupervisorJob())
        WidgetPinResultReceiver.listener = { type -> emitWidgetPinned(type) }
    }

    override fun invalidate() {
        super.invalidate()
        WidgetPinResultReceiver.listener = null
        if (::moduleScope.isInitialized) {
            moduleScope.cancel()
        }
    }

    override fun onClear(promise: Promise) {
        moduleScope.launch {
            val result = runCatching {
                log.d("Clearing sermon widget preference...")
                moduleDependencies.sermonRepository().clear()
            }.onFailure { e ->
                CrashlyticsHelper.recordException(
                    e,
                    "Error clear Widget Preferences: ${e.message}",
                    tag = TAG
                )
            }

            result
                .onSuccess { promise.resolve(null) }
                .onFailure { e ->
                    CrashlyticsHelper.recordException(
                        e,
                        "Error in WidgetUpdateModule: ${e.message}",
                        tag = TAG
                    )
                    promise.reject("WIDGET_UPDATE_ERROR", e.message, e)
                }
        }
    }

    override fun onSermonUpdated(sermonData: String, promise: Promise) {
        moduleScope.launch {
            val saveSermonToPrefs = runCatching {
                log.d("Saving sermon to Widget Preference...")
                val resolver = moduleDependencies.getBibleReferenceResolver()
                val sermonDto = json.decodeFromString<SermonDto>(sermonData)
                WidgetDiagnostics.record(reactApplicationContext, "JS_PUSH", "type" to "sermon", "date" to sermonDto.date)
                log.d("SermonDto: $sermonDto")
                val resolvedDto = runCatching { resolver.resolveDto(sermonDto) }
                    .onFailure { e ->
                        CrashlyticsHelper.recordException(
                            e,
                            "BibleReferenceResolver failed in RN bridge: ${sermonDto.content}",
                            tag = TAG,
                        )
                    }
                    .getOrNull() ?: return@runCatching
                moduleDependencies.sermonRepository().save(resolvedDto)
                AnalyticsHelper.logUpdateSermonEvent(SermonEventSource.RN_MODULE)
                log.d("Sermon saved to prefs successfully")
            }.onFailure { e ->
                CrashlyticsHelper.recordException(
                    e,
                    "Error saving sermon data: ${e.message}",
                    tag = TAG
                )
            }

            saveSermonToPrefs
                .onSuccess { promise.resolve(true) }
                .onFailure { e ->
                    CrashlyticsHelper.recordException(
                        e,
                        "Error in WidgetUpdateModule: ${e.message}",
                        tag = TAG
                    )
                    promise.reject("WIDGET_UPDATE_ERROR", e.message, e)
                }
        }
    }

    override fun resolveBibleReferences(jsonString: String, promise: Promise) {
        moduleScope.launch {
            runCatching {
                val resolver = moduleDependencies.getBibleReferenceResolver()
                resolver.resolveBibleReferencesJson(jsonString)
            }
                .onSuccess { promise.resolve(it) }
                .onFailure { e ->
                    CrashlyticsHelper.recordException(
                        e,
                        "resolveBibleReferences failed for: $jsonString",
                        tag = TAG,
                    )
                    promise.reject("RESOLVE_BIBLE_REFERENCES_ERROR", e.message, e)
                }
        }
    }

    override fun getYoutubeLinkEnabled(promise: Promise) {
        runCatching { moduleDependencies.getWidgetPrefs().isEnabled() }
            .onSuccess { promise.resolve(it) }
            .onFailure { e ->
                CrashlyticsHelper.recordException(
                    e,
                    "Error reading youtube link pref: ${e.message}",
                    tag = TAG,
                )
                promise.reject("YOUTUBE_LINK_PREF_ERROR", e.message, e)
            }
    }

    override fun setYoutubeLinkEnabled(enabled: Boolean, promise: Promise) {
        moduleScope.launch {
            runCatching { moduleDependencies.getWidgetPrefs().setEnabled(enabled) }
                .onSuccess { promise.resolve(null) }
                .onFailure { e ->
                    CrashlyticsHelper.recordException(
                        e,
                        "Error writing youtube link pref: ${e.message}",
                        tag = TAG,
                    )
                    promise.reject("YOUTUBE_LINK_PREF_ERROR", e.message, e)
                }
        }
    }

    // iOS 전용 (App Group 조회). Android에는 App Group 개념이 없어 항상 null.
    override fun getAppGroupData(key: String, promise: Promise) {
        promise.resolve(null)
    }

    // iOS 전용 ([#306] App Group 대기열 드레인용). Android에는 App Group 개념이 없어 no-op.
    override fun removeAppGroupData(key: String, promise: Promise) {
        promise.resolve(null)
    }

    // iOS 전용 ([#306]) — NotificationService(Extension)가 RN AsyncStorage를 못 읽어 App Group
    // 미러링이 필요한 iOS와 달리, Android는 MyFirebaseMessagingService가 AsyncStorage를 직접
    // 읽고 쓸 수 있어(app.mannadev.meditation.data.AsyncStorage) no-op이다.
    override fun setWorshipSetting(worshipSetting: String, promise: Promise) {
        promise.resolve(null)
    }

    override fun onQtUpdated(qtData: String, promise: Promise) {
        moduleScope.launch {
            val saveResult = runCatching {
                log.d("Saving QT to Widget Preference...")
                val qtDto = json.decodeFromString<QtDto>(qtData)
                WidgetDiagnostics.record(reactApplicationContext, "JS_PUSH", "type" to "qt", "date" to qtDto.date)
                moduleDependencies.qtRepository().save(qtDto)
                log.d("QT saved to prefs successfully")
            }.onFailure { e ->
                CrashlyticsHelper.recordException(e, "Error saving QT data: ${e.message}", tag = TAG)
            }

            saveResult
                .onSuccess { promise.resolve(true) }
                .onFailure { e ->
                    promise.reject("QT_UPDATE_ERROR", e.message, e)
                }
        }
    }

    override fun onWidgetDesignUpdated(designData: String, promise: Promise) {
        moduleScope.launch {
            val saveResult = runCatching {
                log.d("Saving sermon widget design to prefs...")
                val designDto = json.decodeFromString<WidgetDesignDto>(designData)
                val persisted = moduleDependencies.sermonWidgetDesignRepository().save(designDto)
                log.d("Sermon widget design saved to prefs successfully")
                persisted
            }.onFailure { e ->
                CrashlyticsHelper.recordException(
                    e,
                    "Error saving sermon widget design data: ${e.message}",
                    tag = TAG
                )
            }

            saveResult
                // RN이 피커의 임시 캐시 경로 대신 영구 저장 경로를 캐싱하도록 반환값을 그대로 돌려준다.
                .onSuccess { persisted -> promise.resolve(json.encodeToString(persisted)) }
                .onFailure { e ->
                    promise.reject("WIDGET_DESIGN_UPDATE_ERROR", e.message, e)
                }
        }
    }

    override fun onQtWidgetDesignUpdated(designData: String, promise: Promise) {
        moduleScope.launch {
            val saveResult = runCatching {
                log.d("Saving QT widget design to prefs...")
                val designDto = json.decodeFromString<WidgetDesignDto>(designData)
                val persisted = moduleDependencies.qtWidgetDesignRepository().save(designDto)
                log.d("QT widget design saved to prefs successfully")
                persisted
            }.onFailure { e ->
                CrashlyticsHelper.recordException(
                    e,
                    "Error saving QT widget design data: ${e.message}",
                    tag = TAG
                )
            }

            saveResult
                .onSuccess { persisted -> promise.resolve(json.encodeToString(persisted)) }
                .onFailure { e ->
                    promise.reject("QT_WIDGET_DESIGN_UPDATE_ERROR", e.message, e)
                }
        }
    }

    // 사진 피커가 만드는 파일은 휘발성 캐시/임시 디렉토리에 있을 수 있어([#252]) 앱이 직접
    // 관리하는 cacheDir로 즉시 복사하고, 그 경로를 돌려준다 — "최근 이미지" 목록/이후 저장
    // 시점까지 안전하게 참조할 수 있게 한다. content://, file:// 둘 다 처리하기 위해
    // ContentResolver를 통해 읽는다.
    override fun persistPickedImage(sourceUri: String, promise: Promise) {
        moduleScope.launch {
            val result = runCatching {
                val resolver = reactApplicationContext.contentResolver
                val parsedUri = Uri.parse(sourceUri)
                val extension = sourceUri.substringAfterLast('.', "jpg").substringBefore('?')
                val destFile = File(reactApplicationContext.cacheDir, "picked_image_${UUID.randomUUID()}.$extension")
                val inputStream = resolver.openInputStream(parsedUri)
                    ?: throw IllegalStateException("Cannot open input stream for $sourceUri")
                inputStream.use { input ->
                    FileOutputStream(destFile).use { output -> input.copyTo(output) }
                }
                Uri.fromFile(destFile).toString()
            }.onFailure { e ->
                CrashlyticsHelper.recordException(
                    e,
                    "Error persisting picked image: ${e.message}",
                    tag = TAG
                )
            }

            result
                .onSuccess { uri -> promise.resolve(uri) }
                .onFailure { e ->
                    promise.reject("PERSIST_PICKED_IMAGE_ERROR", e.message, e)
                }
        }
    }

    // "최근 이미지" 목록에서 밀려난 사진의 persistPickedImage 캐시 파일을 정리한다([#253]).
    override fun deletePersistedImage(path: String, promise: Promise) {
        moduleScope.launch {
            val result = runCatching {
                val filePath = Uri.parse(path).path ?: path
                File(filePath).delete()
            }.onFailure { e ->
                CrashlyticsHelper.recordException(
                    e,
                    "Error deleting persisted image: ${e.message}",
                    tag = TAG
                )
            }

            result
                .onSuccess { promise.resolve(null) }
                .onFailure { e ->
                    promise.reject("DELETE_PERSISTED_IMAGE_ERROR", e.message, e)
                }
        }
    }

    // 연타로 리포트(+ Crashlytics non-fatal)가 여러 번 만들어지지 않게 한 번에 하나만 처리한다.
    private val reportInFlight = AtomicBoolean(false)

    override fun reportWidgetDiagnostics(promise: Promise) {
        if (!reportInFlight.compareAndSet(false, true)) {
            promise.reject("WIDGET_DIAGNOSTICS_IN_FLIGHT", "위젯 진단 리포트를 이미 전송 중입니다.")
            return
        }
        // ATOMIC: 모듈이 이미 정리돼 scope가 취소됐어도 본문을 실행해 promise와 in-flight 플래그를 반드시 정리한다.
        moduleScope.launch(Dispatchers.IO, start = CoroutineStart.ATOMIC) {
            try {
                val report = runCatching { WidgetDiagnostics.sendReport(reactApplicationContext) }
                    .getOrElse { e ->
                        CrashlyticsHelper.recordException(e, "Error sending widget diagnostics report", tag = TAG)
                        promise.reject("WIDGET_DIAGNOSTICS_ERROR", e.message, e)
                        return@launch
                    }
                // 큰 리포트를 JS 브리지로 넘기지 않는다 — 네이티브에서 클립보드에 복사하고 성공 여부만 돌려준다.
                runCatching {
                    withContext(Dispatchers.Main) {
                        val clipboard = reactApplicationContext.getSystemService(ClipboardManager::class.java)
                        clipboard.setPrimaryClip(ClipData.newPlainText("widget diagnostics", report))
                    }
                }.onSuccess {
                    promise.resolve(true)
                }.onFailure { e ->
                    // 모듈 정리(JS 리로드 등)로 취소된 것은 클립보드 실패가 아니다 — non-fatal 없이 정리만 한다.
                    if (e is CancellationException) {
                        promise.reject("WIDGET_DIAGNOSTICS_CANCELLED", "모듈이 정리되어 클립보드 복사를 건너뛰었습니다.", e)
                        throw e
                    }
                    CrashlyticsHelper.recordException(e, "Error copying widget diagnostics report to clipboard", tag = TAG)
                    promise.reject("WIDGET_DIAGNOSTICS_CLIPBOARD_ERROR", "Crashlytics 전송은 완료, 클립보드 복사 실패: ${e.message}", e)
                }
            } finally {
                reportInFlight.set(false)
            }
        }
    }

    // [ISSUE-356] 위젯 설치 안내 ------------------------------------------------------------

    override fun isWidgetPinSupported(promise: Promise) {
        runCatching { WidgetPinHelper.isPinSupported(reactApplicationContext) }
            .onSuccess { promise.resolve(it) }
            .onFailure { e ->
                CrashlyticsHelper.recordException(e, "Error checking widget pin support", tag = TAG)
                promise.resolve(false)
            }
    }

    override fun requestPinWidget(widgetType: String, promise: Promise) {
        runCatching { WidgetPinHelper.requestPin(reactApplicationContext, widgetType) }
            .onSuccess { promise.resolve(it) }
            .onFailure { e ->
                CrashlyticsHelper.recordException(e, "Error requesting widget pin: $widgetType", tag = TAG)
                promise.reject("WIDGET_PIN_ERROR", e.message, e)
            }
    }

    override fun getInstalledWidgetTypes(promise: Promise) {
        runCatching { WidgetPinHelper.installedTypes(reactApplicationContext) }
            .onSuccess { types ->
                val array = Arguments.createArray()
                types.forEach { array.pushString(it) }
                promise.resolve(array)
            }
            .onFailure { e ->
                CrashlyticsHelper.recordException(e, "Error reading installed widgets", tag = TAG)
                promise.reject("WIDGET_INSTALLED_ERROR", e.message, e)
            }
    }

    private fun emitWidgetPinned(widgetType: String) {
        if (reactApplicationContext.lifecycleState == LifecycleState.BEFORE_CREATE) return
        runCatching {
            val params = Arguments.createMap().apply { putString("widgetType", widgetType) }
            reactApplicationContext
                .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit(EVENT_WIDGET_PINNED, params)
        }.onFailure { e ->
            CrashlyticsHelper.recordException(e, "Failed to emit $EVENT_WIDGET_PINNED", tag = TAG)
        }
    }
}