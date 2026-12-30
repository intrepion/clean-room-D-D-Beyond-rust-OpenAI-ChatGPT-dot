"""Run targeted mutations in a disposable source copy, never change the checkout."""
import pathlib, shutil, subprocess, tempfile
root=pathlib.Path(__file__).resolve().parents[1]
mutations=[
 ("modifier floor","(i16::from(score) - 10).div_euclid(2)","(i16::from(score) - 10) / 2"),
 ("shield bonus","if self.shield { 2 } else { 0 }","if self.shield { 1 } else { 0 }"),
 ("advantage","dice[0].max(dice[1])","dice[0].min(dice[1])"),
 ("clamp health",".clamp(0, self.derived().max_hp)",".clamp(1, self.derived().max_hp)"),
]
with tempfile.TemporaryDirectory(prefix="wayfarer-mutations-") as tmp:
    copy=pathlib.Path(tmp)
    for file in ("Cargo.toml","Cargo.lock","rust-toolchain.toml"):shutil.copy2(root/file,copy/file)
    shutil.copytree(root/"crates",copy/"crates")
    path=copy/"crates/rules/src/lib.rs"
    original=path.read_text()
    for name,old,new in mutations:
        assert original.count(old)==1,(name,"mutation target disappeared")
        path.write_text(original.replace(old,new))
        result=subprocess.run(["cargo","test","--locked","-p","wayfarer-rules","--test","rules"],cwd=copy,capture_output=True,text=True)
        if result.returncode==0 or "test result: FAILED" not in result.stdout:
            raise SystemExit(f"Mutation not killed by tests: {name}\n{result.stdout}\n{result.stderr}")
        print("Killed:",name)
        path.write_text(original)
