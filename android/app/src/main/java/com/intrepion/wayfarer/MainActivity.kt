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
    private lateinit var classChoice: Spinner
    private lateinit var damage: Button
    private lateinit var heal: Button
    private lateinit var rollInitiative: Button
    private var current: JSONObject? = null
    private var initiative = 0
    private val random = SecureRandom()
    private fun execute(command: JSONObject): JSONObject {
        val result=JSONObject(NativeBridge.command(command.toString()))
        require(result.optString("kind")!="error"){result.optString("error")}
        return result
    }
    private fun show(sheet: JSONObject) {
        val c=sheet.getJSONObject("character")
        val d=sheet.getJSONObject("derived")
        display.text="${c.getString("name")} · ${c.getString("class")}\nHP ${c.getInt("hp")} / ${d.getInt("max_hp")}\nArmor class ${d.getInt("ac")}\nInitiative ${d.getInt("initiative")}"
        current = c
        initiative = d.getInt("initiative")
        damage.isEnabled = c.getInt("hp") > 0
        heal.isEnabled = c.getInt("hp") < d.getInt("max_hp")
        rollInitiative.isEnabled = true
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
        classChoice=Spinner(this).apply{adapter=ArrayAdapter(this@MainActivity,android.R.layout.simple_spinner_dropdown_item,NativeBridge.classes);setSelection(NativeBridge.classes.indexOf("fighter"))}
        layout.addView(TextView(this).apply{text="Class"})
        layout.addView(classChoice)
        layout.addView(Button(this).apply{text="Create character";setOnClickListener{
            runCatching{show(execute(JSONObject().put("action","create").put("name",name.text.toString()).put("class",classChoice.selectedItem.toString()).put("ancestry","Human").put("background","Wanderer").put("scores",org.json.JSONArray(listOf(15,14,13,12,10,8)))).getJSONObject("sheet"));status.text="Saved on this device"}.onFailure{status.text=it.message}
        }})
        layout.addView(display)
        damage=Button(this).apply{text="−1 HP";isEnabled=false;setOnClickListener{adjust(-1)}}
        heal=Button(this).apply{text="+1 HP";isEnabled=false;setOnClickListener{adjust(1)}}
        layout.addView(LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL;addView(damage,LinearLayout.LayoutParams(0,LinearLayout.LayoutParams.WRAP_CONTENT,1f));addView(heal,LinearLayout.LayoutParams(0,LinearLayout.LayoutParams.WRAP_CONTENT,1f))})
        rollInitiative=Button(this).apply{text="Roll initiative";isEnabled=false;setOnClickListener{
            if(current!=null)runCatching{val result=execute(JSONObject().put("action","roll").put("sides",20).put("count",1).put("bonus",initiative).put("mode","normal").put("entropy",org.json.JSONArray(listOf(random.nextInt(20)))));status.text="Initiative: ${result.getJSONObject("roll").getInt("total")}"}.onFailure{status.text=it.message}
        }}
        layout.addView(rollInitiative)
        layout.addView(Button(this).apply{text="Roll d20";setOnClickListener{
            runCatching{val result=execute(JSONObject().put("action","roll").put("sides",20).put("count",1).put("bonus",0).put("mode","normal").put("entropy",org.json.JSONArray(listOf(random.nextInt(20)))));status.text="d20: ${result.getJSONObject("roll").getInt("total")}"}.onFailure{status.text=it.message}
        }})
        layout.addView(status)
        layout.addView(TextView(this).apply{text="Rules: SRD 5.2.1 by Wizards of the Coast LLC · CC BY 4.0 — https://www.dndbeyond.com/srd"})
        setContentView(ScrollView(this).apply{addView(layout)})
        getPreferences(MODE_PRIVATE).getString("character",null)?.let{
            runCatching{val c=JSONObject(it);name.setText(c.getString("name"));classChoice.setSelection(NativeBridge.classes.indexOf(c.getString("class")).coerceAtLeast(0));show(execute(JSONObject().put("action","inspect").put("character",c)).getJSONObject("sheet"))}.onFailure{status.text="Saved character could not be read"}
        }
    }
    private fun adjust(delta: Int) {
        val character=current ?: return
        runCatching {
            val result=JSONObject(NativeBridge.adjustHp(character.toString(),delta))
            require(result.optString("kind")=="sheet"){result.optString("error")}
            show(result.getJSONObject("sheet"))
            status.text="Saved on this device"
        }.onFailure{status.text=it.message}
    }
}
