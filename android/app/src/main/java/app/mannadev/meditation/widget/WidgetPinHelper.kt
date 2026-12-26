package app.mannadev.meditation.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build

/**
 * 앱 안에서 홈 화면 위젯 추가를 안내하는 기능([ISSUE-356])의 Android 쪽 구현.
 *
 * JS는 위젯을 아래 문자열 타입으로만 부른다. 타입 ↔ AppWidgetProvider(Receiver) 대응은
 * [providerClassFor]에 한 곳으로 모아 둔다. JS 쪽 정의는 src/types/WidgetInstall.ts.
 */
object WidgetPinHelper {
    const val TYPE_SERMON_SMALL = "sermon_small"
    const val TYPE_SERMON_LARGE = "sermon_large"
    const val TYPE_QT_SMALL = "qt_small"
    const val TYPE_QT_LARGE = "qt_large"

    val ALL_TYPES = listOf(TYPE_SERMON_SMALL, TYPE_SERMON_LARGE, TYPE_QT_SMALL, TYPE_QT_LARGE)

    const val ACTION_WIDGET_PINNED = "app.mannadev.meditation.action.WIDGET_PINNED"
    const val EXTRA_WIDGET_TYPE = "app.mannadev.meditation.extra.WIDGET_TYPE"

    fun providerClassFor(type: String): Class<*>? = when (type) {
        TYPE_SERMON_SMALL -> VerseWidgetSmallReceiver::class.java
        TYPE_SERMON_LARGE -> VerseWidgetLargeReceiver::class.java
        TYPE_QT_SMALL -> QtWidgetSmallReceiver::class.java
        TYPE_QT_LARGE -> QtWidgetLargeReceiver::class.java
        else -> null
    }

    /** 런처가 앱의 위젯 고정 요청(시스템 '홈 화면에 추가' 창)을 지원하는지. */
    fun isPinSupported(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return false
        val manager = context.getSystemService(AppWidgetManager::class.java) ?: return false
        return manager.isRequestPinAppWidgetSupported
    }

    /**
     * 시스템 '홈 화면에 추가' 창을 띄운다. 창이 떴으면 true.
     * 사용자가 '추가'를 누르면 [WidgetPinResultReceiver]가 성공 콜백을 받는다.
     * '취소'는 콜백이 오지 않는다.
     */
    fun requestPin(context: Context, type: String): Boolean {
        if (!isPinSupported(context)) return false
        val providerClass = providerClassFor(type) ?: return false
        val manager = context.getSystemService(AppWidgetManager::class.java) ?: return false

        // 시스템이 EXTRA_APPWIDGET_ID를 채워 보내므로 MUTABLE이어야 한다.
        // Android 14+ 규칙에 맞게 컴포넌트를 명시한 intent로 만든다.
        val callbackIntent = Intent(context, WidgetPinResultReceiver::class.java).apply {
            action = ACTION_WIDGET_PINNED
            putExtra(EXTRA_WIDGET_TYPE, type)
        }
        val mutableFlag = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0
        val successCallback = PendingIntent.getBroadcast(
            context,
            ALL_TYPES.indexOf(type),
            callbackIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or mutableFlag,
        )
        return manager.requestPinAppWidget(ComponentName(context, providerClass), null, successCallback)
    }

    /** 지금 홈 화면에 놓여 있는 위젯 타입 목록(중복 없음). */
    fun installedTypes(context: Context): List<String> {
        val manager = AppWidgetManager.getInstance(context) ?: return emptyList()
        return ALL_TYPES.filter { type ->
            val providerClass = providerClassFor(type) ?: return@filter false
            manager.getAppWidgetIds(ComponentName(context, providerClass)).isNotEmpty()
        }
    }
}
