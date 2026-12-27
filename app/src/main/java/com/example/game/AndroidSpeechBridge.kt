package com.example.game

import android.content.Context
import android.speech.tts.TextToSpeech
import android.webkit.JavascriptInterface
import java.util.Locale

class AndroidSpeechBridge(context: Context) : TextToSpeech.OnInitListener {
    private var tts: TextToSpeech? = TextToSpeech(context.applicationContext, this)
    @Volatile
    private var ready: Boolean = false

    override fun onInit(status: Int) {
        if (status == TextToSpeech.SUCCESS) {
            ready = true
            tts?.language = Locale("en", "IN").takeIf {
                val res = tts?.isLanguageAvailable(it) ?: TextToSpeech.LANG_NOT_SUPPORTED
                res >= TextToSpeech.LANG_AVAILABLE
            } ?: Locale.ENGLISH
        }
    }

    @JavascriptInterface
    fun speak(text: String, lang: String) {
        if (!ready || text.isBlank()) return
        val engine = tts ?: return
        val safeText = text.trim().take(320)
        if (lang.isNotBlank()) {
            val parts = lang.split("-", "_")
            val locale = if (parts.size >= 2) Locale(parts[0], parts[1]) else Locale(parts[0])
            val availability = engine.isLanguageAvailable(locale)
            if (availability >= TextToSpeech.LANG_AVAILABLE) {
                engine.language = locale
            }
        }
        engine.speak(safeText, TextToSpeech.QUEUE_FLUSH, null, "pasca_${System.currentTimeMillis()}")
    }

    @JavascriptInterface
    fun stop() {
        if (!ready) return
        tts?.stop()
    }

    fun shutdown() {
        ready = false
        tts?.stop()
        tts?.shutdown()
        tts = null
    }
}
