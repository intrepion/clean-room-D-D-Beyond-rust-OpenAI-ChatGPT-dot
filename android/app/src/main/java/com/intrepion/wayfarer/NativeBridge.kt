package com.intrepion.wayfarer
object NativeBridge {
    init { System.loadLibrary("wayfarer_jni") }
    external fun execute(input: ByteArray): ByteArray?
    fun command(json: String): String = requireNotNull(execute(json.toByteArray(Charsets.UTF_8))).toString(Charsets.UTF_8)
}
