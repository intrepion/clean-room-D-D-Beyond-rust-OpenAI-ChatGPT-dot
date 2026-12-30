import com.intrepion.wayfarer.NativeBridge
fun main() {
    val sheet = NativeBridge.command("""{"action":"create","name":"Mira 🧭","class":"fighter","ancestry":"Human","background":"Wanderer","scores":[15,14,13,12,10,8]}""")
    check(sheet.contains("Mira 🧭") && sheet.contains("\"hp\":11"))
    check(NativeBridge.command("""{"action":"roll","sides":20,"count":1,"bonus":2,"mode":"normal","entropy":[19]}""") == """{"kind":"roll","roll":{"dice":[20],"total":22}}""")
    check(NativeBridge.execute(ByteArray(4*1024*1024+1)) == null)
    println("Kotlin ↔ JNI ↔ Rust bridge verified")
}
