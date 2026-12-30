"""Run targeted mutations in a disposable source copy, never change the checkout."""
import pathlib, shutil, subprocess, tempfile
root=pathlib.Path(__file__).resolve().parents[1]
mutations=[
 ("lib.rs","inventory weight includes every unit","u64::from(weight) * u64::from(item.quantity)","u64::from(weight)"),
 ("lib.rs","Thief fourth attunement requires Rogue 13","rogue_level >= 13","rogue_level >= 12"),
 ("lib.rs","attunement rejects duplicate named item","old.attuned && old.name.eq_ignore_ascii_case(&item.name)","false"),
 ("lib.rs","Alert applies only to guided Criminal","o.background == origin::Background::Criminal","o.background != origin::Background::Criminal"),
 ("combat.rs","Human Resourceful long rest only","o.species == crate::origin::Species::Human","o.species != crate::origin::Species::Human"),
 ("subclasses.rs","subclass requires class level three","c.class_level(class) < 3","c.class_level(class) < 2"),
 ("subclasses.rs","one subclass per class","old.definition().class == class","old.definition().class != class"),
 ("lib.rs","lowering class level preserves chosen subclass","if primary < 3","if primary < 2"),
 ("progression.rs","multiclass cannot bypass starting-class prerequisite","!qualifies(next.class, next.scores)","false"),
 ("spellcasting/mod.rs","primary caster slot level","let level = c.primary_level();","let level = c.progression.level;"),
 ("lib.rs","multiclass secondary HP uses average rather than maximum","a.class.hit_die() / 2 + 1 + con","a.class.hit_die() + con"),
 ("progression.rs","feat slot cannot be claimed twice","old.level == decision.level","old.level == 0"),
 ("progression.rs","Grappler prerequisite","next.scores[0].max(next.scores[1]) < 13","next.scores[0].max(next.scores[1]) < 12"),
 ("progression.rs","undo subtracts applied ability gains","score.checked_sub(bonus)","score.checked_add(bonus)"),
 ("combat.rs","inspiration spend clears availability","next.combat.heroic_inspiration = false;","next.combat.heroic_inspiration = true;"),
 ("combat.rs","long rest only resource refresh","long && resource.recharge == Recharge::LongRest","resource.recharge == Recharge::LongRest"),
 ("combat.rs","minimum healing per spent Hit Die","next.change_hp((i16::from(die) + modifier(next.scores[2])).max(1));","next.change_hp(i16::from(die) + modifier(next.scores[2]));"),
 ("collection.rs","reward remainder favors roster order","(rank as u32) < total % count","(rank as u32) > total % count"),
 ("collection.rs","reward preview replay rejected","expected_id != self.campaigns.next_id","false"),
 ("collection.rs","reversal subtracts exact reward","current.checked_sub(delta)","current.checked_add(delta)"),
 ("campaign.rs","encounter history retains newest entries","self.history.remove(0);","self.history.pop();"),
 ("campaign.rs","redo restores changed HP","p.hp = redo.hp;","p.hp = undo.hp;"),
 ("campaign.rs","finished encounter is read-only","e.completion.is_some() && !info.allow_finished","false"),
 ("combat.rs","monster life is GM-adjudicated","if track && remaining <= -max","if remaining <= -max"),
 ("campaign.rs","undo restores complete life state","p.vitality = undo.vitality;","p.vitality = Vitality::default();"),
 ("campaign.rs","death save tracking mode","self.death_saves = Some(enabled);","self.death_saves = Some(!enabled);"),
 ("campaign.rs","timed condition countdown","*rounds -= 1;","*rounds += 1;"),
 ("campaign.rs","timed condition expiry","0 => true,\n                    1 => false,","0 => true,\n                    1 => true,"),
 ("campaign.rs","one condition instance","p.conditions.retain(|(old, _)| *old != condition);","p.conditions.retain(|_| true);"),
 ("campaign.rs","resource duplicate prevention","p.resources.retain(|(key, _)| key != &name);","p.resources.retain(|_| true);"),
 ("campaign.rs","resource capacity","p.resources.len() > 12","p.resources.len() > 13"),
 ("campaign.rs","fresh template clears spent resources","p.id = next.allocate()?;\n                    p.hp = p.max_hp;\n                    p.resources.clear();","p.id = next.allocate()?;\n                    p.hp = p.max_hp;"),
 ("campaign.rs","previous turn wraps to prior round","self.round -= 1;","self.round += 1;"),
 ("campaign.rs","undo restores exact HP","p.hp = undo.hp;","p.hp = 0;"),
 ("campaign.rs","campaign import preserves insertion ties","e.participants.sort_by_key(|p| p.id);","e.participants.sort_by_key(|p| std::cmp::Reverse(p.id));"),
 ("campaign.rs","encounter mixed-level XP sums","*total += amount;","*total = amount;"),
 ("campaign.rs","unknown XP never gives a complete estimate","if unknown > 0 {","if unknown > 1 {"),
 ("campaign.rs","encounter high budget boundary","known_xp <= targets[2]","known_xp < targets[2]"),
 ("campaign.rs","template capacity","c.templates.len() > 12","c.templates.len() > 13"),
 ("campaign.rs","fresh encounter restores HP","p.id = next.allocate()?;\n                    p.hp = p.max_hp;","p.id = next.allocate()?;"),
 ("campaign.rs","reset clears active turn","e.round = 1;\n                e.turn = None;","e.round = 1;"),
 ("campaign.rs","import link remapping","*link = link.map(|old| ids[&old]);","*link = link.map(|old| {let _=ids[&old];old});"),
 ("collection.rs","import keeps active character","self.active = active.or(self.active);","self.active = self.active.or(active);"),
 ("campaign.rs","timeline capacity","session.events.len() > 20","session.events.len() > 21"),
 ("campaign.rs","timeline quest unlink","event.profile.quest = None;","event.profile.quest = Some(id);"),
 ("campaign.rs","session edit preserves events","entry.notes = notes;","entry.events.clear(); entry.notes = notes;"),
 ("campaign.rs","quest capacity","c.quests.len() > 40","c.quests.len() > 41"),
 ("campaign.rs","objective capacity","q.objectives.len() > 20","q.objectives.len() > 21"),
 ("campaign.rs","world directory capacity","c.world.len() > 60","c.world.len() > 61"),
 ("campaign.rs","world relationship cleanup","w.profile.related = None;","w.profile.related = Some(id);"),
 ("campaign.rs","NPC location cleanup","n.profile.location_id = None;","n.profile.location_id = Some(id);"),
 ("campaign.rs","NPC directory capacity","c.npcs.len() > 50","c.npcs.len() > 51"),
 ("campaign.rs","NPC relationship cleanup","n.profile.party_member = None;","n.profile.party_member = Some(id);"),
 ("campaign.rs","preparation task limit","prep.tasks.len() > 20","prep.tasks.len() > 21"),
 ("campaign.rs","preparation completion","task.done = done","task.done = !done"),
 ("collection.rs","aggregate document limit","after > MAX_SAVED_BYTES && after > before","after > MAX_SAVED_BYTES && after < before"),
 ("campaign.rs","party capacity","c.party.len() > 10","c.party.len() > 11"),
 ("campaign.rs","linked member uniqueness","!linked.insert(n)","{linked.insert(n); false}"),
 ("campaign.rs","session capacity","c.sessions.len() > 24","c.sessions.len() > 25"),
 ("campaign.rs","session chronology","(&s.date, s.id)","(&s.date, u32::MAX-s.id)"),
 ("campaign.rs","leap-year validation","y.is_multiple_of(400)","!y.is_multiple_of(400)"),
 ("library.rs","creature bookmark identity","CREATURE_NAMES\n                .binary_search(&name.as_str())\n                .is_ok()","CREATURE_NAMES\n                .binary_search(&name.as_str())\n                .is_err()"),
 ("campaign.rs","initiative order","std::cmp::Reverse(p.initiative)","std::cmp::Reverse(-p.initiative)"),
 ("campaign.rs","round advancement","self.round.saturating_add(1)","self.round.saturating_add(0)"),
 ("campaign.rs","active participant removal","if e.turn == Some(id)","if e.turn != Some(id)"),
 ("lib.rs","modifier floor","(i16::from(score) - 10).div_euclid(2)","(i16::from(score) - 10) / 2"),
 ("lib.rs","shield bonus","if self.shield { 2 } else { 0 }","if self.shield { 1 } else { 0 }"),
 ("lib.rs","advantage","dice[0].max(dice[1])","dice[0].min(dice[1])"),
 ("lib.rs","clamp health",".clamp(0, self.derived().max_hp)",".clamp(1, self.derived().max_hp)"),
 ("collection.rs","duplicate IDs","!seen.insert(e.id)","{seen.insert(e.id); false}"),
 ("collection.rs","active character deletion","if self.active == Some(id)","if self.active != Some(id)"),
 ("collection.rs","capacity","self.characters.len() >= MAX_CHARACTERS","self.characters.len() > MAX_CHARACTERS"),
 ("progression.rs","proficiency tiers","/ 4","/ 5"),
 ("progression.rs","fixed health gain","die / 2 + 1 + con","die / 2 + con"),
 ("progression.rs","point budget","spent > 27","spent > 28"),
 ("origin.rs","language uniqueness","self.languages[0] == self.languages[1]","self.languages[0] != self.languages[1]"),
 ("origin.rs","background bonus allocation",".sum::<u16>() != 3",".sum::<u16>() != 2"),
 ("origin.rs","class training count","training.len() != count","training.len() > count"),
 ("combat.rs","temporary HP absorption","amount.min(self.temporary_hp)","0"),
 ("combat.rs","massive damage threshold","remaining <= -max","remaining < -max"),
 ("combat.rs","critical damage dice","view.count * if critical { 2 } else { 1 }","view.count * if critical { 1 } else { 1 }"),
 ("combat.rs","hit dice expenditure","next.combat.hit_dice_spent += 1","next.combat.hit_dice_spent += 0"),
 ("spellcasting/mod.rs","spell slot expenditure","next.spellbook.spent[index] += 1","next.spellbook.spent[index] += 0"),
 ("spellcasting/mod.rs","pact recovery","if long || casting(c).is_some_and(|p| p.pact)","if long"),
 ("spellcasting/mod.rs","concentration replacement","&& !replace_concentration","&& replace_concentration"),
 ("library.rs","homebrew stable identity",".checked_add(1)",".checked_add(0)"),
 ("library.rs","duplicate bookmark prevention","!next.bookmarks.contains(&key)","true"),
 ("library.rs","homebrew bookmark deletion","*k != ReferenceKey::Homebrew { id }","*k == ReferenceKey::Homebrew { id }"),
]
additional=[
 ("server","lib.rs","wrong bearer equality","!bool::from(token.as_bytes().ct_eq(&self.authorization))","bool::from(token.as_bytes().ct_eq(&self.authorization))"),
 ("server","lib.rs","stale revision overwrite","WHERE id=1 AND revision=?3","WHERE id=1 AND revision>=?3"),
 ("desktop","lib.rs","character navigation","(index + 1) % len","index % len"),
]
cases=[("rules",*item) for item in mutations]+additional
with tempfile.TemporaryDirectory(prefix="wayfarer-mutations-") as tmp:
    copy=pathlib.Path(tmp)
    for file in ("Cargo.toml","Cargo.lock","rust-toolchain.toml"):shutil.copy2(root/file,copy/file)
    shutil.copytree(root/"crates",copy/"crates")
    for package,filename,name,old,new in cases:
        path=copy/"crates"/package/"src"/filename
        original=path.read_text()
        assert original.count(old)==1,(name,"mutation target disappeared")
        path.write_text(original.replace(old,new))
        result=subprocess.run(["cargo","test","--locked","-p","wayfarer-"+package],cwd=copy,capture_output=True,text=True)
        if result.returncode==0 or "test result: FAILED" not in result.stdout:
            raise SystemExit(f"Mutation not killed by tests: {name}\n{result.stdout}\n{result.stderr}")
        print("Killed:",name)
        path.write_text(original)
