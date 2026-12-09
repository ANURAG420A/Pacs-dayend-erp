package com.pacsautomation.dayend

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONObject
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

object DayEndCrypto {
  private const val KEYSTORE_PROVIDER = "AndroidKeyStore"
  private const val KEY_ALIAS = "PacsDayEndCredKey"
  private const val PREFS_NAME = "pacs_dayend_secure"
  private const val KEY_IV = "iv"
  private const val KEY_CIPHER = "cipher"

  private fun getOrCreateKey(): SecretKey {
    val ks = KeyStore.getInstance(KEYSTORE_PROVIDER)
    ks.load(null)
    val existing = ks.getKey(KEY_ALIAS, null) as? SecretKey
    if (existing != null) return existing

    val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE_PROVIDER)
    val spec = KeyGenParameterSpec.Builder(
      KEY_ALIAS,
      KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
    )
      .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
      .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
      .setKeySize(256)
      .build()
    gen.init(spec)
    return gen.generateKey()
  }

  fun saveCredentials(context: Context, username: String, password: String) {
    val payload = JSONObject()
      .put("username", username)
      .put("password", password)
      .toString()
      .toByteArray(Charsets.UTF_8)

    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey())
    val iv = cipher.iv
    val encrypted = cipher.doFinal(payload)

    context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
      .putString(KEY_IV, Base64.encodeToString(iv, Base64.NO_WRAP))
      .putString(KEY_CIPHER, Base64.encodeToString(encrypted, Base64.NO_WRAP))
      .apply()
  }

  fun getCredentials(context: Context): Pair<String, String>? {
    return try {
      val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      val ivB64 = prefs.getString(KEY_IV, null) ?: return null
      val cipherB64 = prefs.getString(KEY_CIPHER, null) ?: return null
      val iv = Base64.decode(ivB64, Base64.NO_WRAP)
      val encrypted = Base64.decode(cipherB64, Base64.NO_WRAP)

      val cipher = Cipher.getInstance("AES/GCM/NoPadding")
      cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(), GCMParameterSpec(128, iv))
      val plain = String(cipher.doFinal(encrypted), Charsets.UTF_8)
      val json = JSONObject(plain)
      val user = json.optString("username", "").trim()
      val pass = json.optString("password", "")
      if (user.isEmpty() || pass.isEmpty()) null else Pair(user, pass)
    } catch (_: Exception) {
      null
    }
  }

  fun clearCredentials(context: Context) {
    context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
      .clear()
      .apply()
  }
}
