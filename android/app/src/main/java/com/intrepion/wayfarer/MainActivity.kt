package com.intrepion.wayfarer

import android.app.Activity
import android.os.Bundle
import android.widget.*
import org.json.JSONObject
import java.security.SecureRandom

class MainActivity: Activity() {
    private lateinit var display: TextView
    private lateinit var status: TextView
    private lateinit var name: EditText
    private val random = SecureRandom()
    private fun execute(command: JSONObject): JSONObject {
        val result=JSONObject(NativeBridge.command(command.toString()))
        require(result.optString("kind")!="error"){result.optString("error")}
        return result
    }
    private fun show(sheet: JSONObject) {
        val c=sheet.getJSONObject("character")
        val d=sheet.getJSONObject("derived")
        display.text="${c.getString("name")}\nHP ${c.getInt("hp")} / ${d.getInt("max_hp")}\nArmor class ${d.getInt("ac")}\nInitiative ${d.getInt("initiative")}"
        getPreferences(MODE_PRIVATE).edit().putString("character",c.toString()).apply()
    }
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val layout=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(32,32,32,32)}
        name=EditText(this).apply{hint="Character name";setText("Mira Thorn");isSingleLine=true}
        display=TextView(this).apply{textSize=22f;text="No adventurer"}
        status=TextView(this)
        layout.addView(TextView(this).apply{text="Wayfarer Ledger";textSize=28f})
        layout.addView(name)
        layout.addView(Button(this).apply{text="Create fighter";setOnClickListener{
            runCatching{show(execute(JSONObject().put("action","create").put("name",name.text.toString()).put("class","fighter").put("ancestry","Human").put("background","Wanderer").put("scores",org.json.JSONArray(listOf(15,14,13,12,10,8)))).getJSONObject("sheet"));status.text="Saved on this device"}.onFailure{status.text=it.message}
        }})
        layout.addView(display)
        layout.addView(Button(this).apply{text="Roll d20";setOnClickListener{
            runCatching{val result=execute(JSONObject().put("action","roll").put("sides",20).put("count",1).put("bonus",0).put("mode","normal").put("entropy",org.json.JSONArray(listOf(random.nextInt(20)))));status.text="d20: ${result.getJSONObject("roll").getInt("total")}"}.onFailure{status.text=it.message}
        }})
        layout.addView(status)
        layout.addView(TextView(this).apply{text="Rules: SRD 5.2.1 by Wizards of the Coast LLC · CC BY 4.0 — https://www.dndbeyond.com/srd"})
        setContentView(ScrollView(this).apply{addView(layout)})
        getPreferences(MODE_PRIVATE).getString("character",null)?.let{
            runCatching{val c=JSONObject(it);name.setText(c.getString("name"));show(execute(JSONObject().put("action","inspect").put("character",c)).getJSONObject("sheet"))}.onFailure{status.text="Saved character could not be read"}
        }
    }
}
