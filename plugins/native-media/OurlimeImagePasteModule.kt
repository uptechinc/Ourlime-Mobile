package com.ourlime.app

import android.content.ClipData
import android.content.Context
import android.net.Uri
import android.util.Log
import android.view.View
import android.view.inputmethod.InputMethodManager
import android.webkit.MimeTypeMap
import android.widget.EditText
import androidx.core.view.ContentInfoCompat
import androidx.core.view.OnReceiveContentListener
import androidx.core.view.ViewCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.facebook.react.uimanager.UIManagerHelper
import java.io.File

/**
 * Lets a chat message box take images: pictures from the keyboard (Gboard's clipboard, GIFs, stickers) and an
 * image pasted from the clipboard. Without it Android keyboards say "Ourlime does not support image pasting here".
 *
 * JavaScript calls enable(reactTag) for a TextInput. The box then tells the keyboard it accepts images, and each
 * image it receives is copied into the app cache (the keyboard's permission to read it is short-lived) and sent to
 * JavaScript as an "OurlimeImagePaste" event: { reactTag, uri, mimeType, fileName, sizeBytes }. Text is left to the
 * box as before.
 */
class OurlimeImagePasteModule(
  private val reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {

  companion object {
    private const val MODULE_NAME = "OurlimeImagePaste"
    private const val PASTE_EVENT = "OurlimeImagePaste"
    private const val TAG = "OurlimeImagePaste"
    private val IMAGE_MIME_TYPES = arrayOf("image/*")
    private const val MAX_IMAGE_BYTES = 25L * 1024L * 1024L
  }

  override fun getName(): String = MODULE_NAME

  @ReactMethod
  fun enable(reactTag: Double, promise: Promise) {
    val tag = reactTag.toInt()
    UiThreadUtil.runOnUiThread {
      try {
        val view = UIManagerHelper.getUIManagerForReactTag(reactContext, tag)?.resolveView(tag)
        if (view !is EditText) {
          promise.resolve(false)
          return@runOnUiThread
        }
        ViewCompat.setOnReceiveContentListener(view, IMAGE_MIME_TYPES, ImageReceiver(tag))
        // A keyboard that is already open read the box's settings when it opened; make it read them again.
        if (view.isFocused) {
          (view.context.getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager)?.restartInput(view)
        }
        promise.resolve(true)
      } catch (error: Exception) {
        Log.w(TAG, "[enable] Error: ${error.message}")
        promise.resolve(false)
      }
    }
  }

  // Required by NativeEventEmitter.
  @ReactMethod
  fun addListener(eventName: String) = Unit

  @ReactMethod
  fun removeListeners(count: Double) = Unit

  private inner class ImageReceiver(private val reactTag: Int) : OnReceiveContentListener {
    override fun onReceiveContent(view: View, payload: ContentInfoCompat): ContentInfoCompat? {
      val clip = payload.clip
      val split = payload.partition { item -> item.uri != null && readImageMimeType(item.uri, clip) != null }
      val images = split.first ?: return payload
      val imageClip = images.clip
      for (index in 0 until imageClip.itemCount) {
        val uri = imageClip.getItemAt(index).uri ?: continue
        val mimeType = readImageMimeType(uri, clip) ?: continue
        // Copied straight away: a keyboard's read permission ends soon after it hands the image over.
        copyToCache(uri, mimeType)?.let { file -> emitImage(reactTag, file, mimeType) }
      }
      return split.second
    }
  }

  private fun readImageMimeType(uri: Uri, clip: ClipData): String? {
    val resolved = try {
      reactContext.contentResolver.getType(uri)
    } catch (error: Exception) {
      null
    }
    val fromClip = (0 until clip.description.mimeTypeCount)
      .map { clip.description.getMimeType(it) }
      .firstOrNull { it.startsWith("image/") && it != "image/*" }
    val mimeType = resolved?.takeIf { it.startsWith("image/") } ?: fromClip
    return mimeType
  }

  private fun copyToCache(uri: Uri, mimeType: String): File? {
    val extension = when (mimeType.lowercase()) {
      "image/jpeg", "image/jpg" -> "jpg"
      else -> MimeTypeMap.getSingleton().getExtensionFromMimeType(mimeType) ?: "img"
    }
    val output = File(reactContext.cacheDir, "ourlime-paste-${System.currentTimeMillis()}.$extension")
    return try {
      var copied = 0L
      reactContext.contentResolver.openInputStream(uri)?.use { input ->
        output.outputStream().use { stream ->
          val buffer = ByteArray(64 * 1024)
          while (true) {
            val read = input.read(buffer)
            if (read < 0) break
            copied += read
            if (copied > MAX_IMAGE_BYTES) throw IllegalStateException("Image is larger than 25 MB")
            stream.write(buffer, 0, read)
          }
        }
      } ?: return null
      if (copied == 0L) null else output
    } catch (error: Exception) {
      Log.w(TAG, "[copyToCache] Error: ${error.message}")
      output.delete()
      null
    }
  }

  private fun emitImage(reactTag: Int, file: File, mimeType: String) {
    val event = Arguments.createMap().apply {
      putInt("reactTag", reactTag)
      putString("uri", Uri.fromFile(file).toString())
      putString("mimeType", mimeType)
      putString("fileName", file.name)
      putDouble("sizeBytes", file.length().toDouble())
    }
    reactContext
      .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
      .emit(PASTE_EVENT, event)
  }
}
