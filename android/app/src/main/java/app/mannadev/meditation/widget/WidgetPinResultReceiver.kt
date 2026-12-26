package app.mannadev.meditation.widget

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import timber.log.Timber

/**
 * requestPinAppWidget 성공 콜백([ISSUE-356]). 사용자가 시스템 창에서 '추가'를 눌러 위젯이
 * 홈 화면에 놓였을 때만 호출된다. 앱이 살아 있으면 [listener]로 JS에 알린다.
 */
class WidgetPinResultReceiver : BroadcastReceiver() {
    companion object {
        /** WidgetUpdateModule이 initialize에서 등록하고 invalidate에서 지운다. */
        @Volatile
        var listener: ((widgetType: String) -> Unit)? = null
    }

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != WidgetPinHelper.ACTION_WIDGET_PINNED) return
        val type = intent.getStringExtra(WidgetPinHelper.EXTRA_WIDGET_TYPE) ?: ""
        Timber.d("Widget pinned: $type")
        listener?.invoke(type)
    }
}
