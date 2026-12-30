package com.intrepion.wayfarer
object NativeBridge {
    val classes = listOf("barbarian","bard","cleric","druid","fighter","monk","paladin","ranger","rogue","sorcerer","warlock","wizard")
    init { System.loadLibrary("wayfarer_jni") }
    external fun execute(input: ByteArray): ByteArray?
    fun command(json: String): String = requireNotNull(execute(json.toByteArray(Charsets.UTF_8))).toString(Charsets.UTF_8)
    // characterJson is the complete validated character object returned by Rust.
    fun adjustHp(characterJson: String, delta: Int): String {
        require(delta == -1 || delta == 1)
        return command("""{"action":"hp","character":$characterJson,"delta":$delta}""")
    }
}
