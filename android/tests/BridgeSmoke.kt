import com.intrepion.wayfarer.NativeBridge
fun main() {
    val sheet = NativeBridge.command("""{"action":"create","name":"Mira 🧭","class":"fighter","ancestry":"Human","background":"Wanderer","scores":[15,14,13,12,10,8]}""")
    check(sheet.contains("Mira 🧭") && sheet.contains("\"hp\":11"))
    check(NativeBridge.command("""{"action":"roll","sides":20,"count":1,"bonus":2,"mode":"normal","entropy":[19]}""") == """{"kind":"roll","roll":{"dice":[20],"total":22}}""")
    check(NativeBridge.execute(ByteArray(4*1024*1024+1)) == null)
    for(characterClass in NativeBridge.classes){
        val result=NativeBridge.command("""{"action":"create","name":"Mira","class":"$characterClass","ancestry":"Human","background":"Wanderer","scores":[15,14,13,12,10,8]}""")
        val character=result.substringAfter("\"character\":").substringBefore(",\"derived\":")
        check(character.contains("\"class\":\"$characterClass\""))
        val hp=Regex("\"hp\":(\\d+)").find(character)!!.groupValues[1].toInt()
        val damaged=NativeBridge.adjustHp(character,-1)
        check(damaged.contains("\"hp\":${hp-1}"))
        val updated=damaged.substringAfter("\"character\":").substringBefore(",\"derived\":")
        val inspected=NativeBridge.command("""{"action":"inspect","character":$updated}""")
        check(inspected.contains("\"hp\":${hp-1}"))
        check(NativeBridge.adjustHp(updated,1).contains("\"hp\":$hp"))
    }
    check(runCatching{NativeBridge.adjustHp("{}",2)}.isFailure)
    println("Kotlin ↔ JNI ↔ Rust bridge: all classes, HP, inspect and dice verified")
}
