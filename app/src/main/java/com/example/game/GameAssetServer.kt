package com.example.game

import android.content.Context
import android.net.Uri
import android.webkit.WebResourceResponse
import java.io.IOException

object GameAssetServer {
    const val HOST = "appassets.androidplatform.net"
    const val BASE_URL = "https://$HOST/assets/"
    const val ENTRY_URL = "${BASE_URL}index.html"

    fun intercept(context: Context, uri: Uri): WebResourceResponse? {
        if (!uri.scheme.equals("https", ignoreCase = true)) return null
        if (!uri.host.equals(HOST, ignoreCase = true)) return null

        val rawPath = uri.path ?: return null
        if (!rawPath.startsWith("/assets/")) return null

        val relativePath = rawPath.removePrefix("/assets/")
        if (relativePath.isEmpty() || relativePath.contains("..") || relativePath.startsWith("/")) {
            return null
        }

        val mimeType = when {
            relativePath.endsWith(".html", ignoreCase = true) -> "text/html"
            relativePath.endsWith(".js", ignoreCase = true) -> "application/javascript"
            relativePath.endsWith(".css", ignoreCase = true) -> "text/css"
            relativePath.endsWith(".json", ignoreCase = true) -> "application/json"
            relativePath.endsWith(".png", ignoreCase = true) -> "image/png"
            relativePath.endsWith(".webp", ignoreCase = true) -> "image/webp"
            relativePath.endsWith(".svg", ignoreCase = true) -> "image/svg+xml"
            relativePath.endsWith(".glb", ignoreCase = true) -> "model/gltf-binary"
            else -> "application/octet-stream"
        }

        return try {
            val stream = context.assets.open(relativePath)
            WebResourceResponse(
                mimeType,
                "UTF-8",
                200,
                "OK",
                mapOf(
                    "Cache-Control" to "public, max-age=86400",
                    "X-Content-Type-Options" to "nosniff",
                ),
                stream,
            )
        } catch (_: IOException) {
            null
        }
    }
}
