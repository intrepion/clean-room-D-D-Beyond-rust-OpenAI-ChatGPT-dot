import org.gradle.api.file.DirectoryProperty
import org.gradle.api.tasks.OutputDirectory
plugins { id("com.android.application") }
android {
    namespace = "com.intrepion.wayfarer"
    compileSdk { version = release(37) { minorApiLevel = 0 } }
    buildToolsVersion = "37.0.0"
    ndkVersion = "30.0.16248370"
    defaultConfig {
        applicationId = "com.intrepion.wayfarer"
        minSdk = 28; targetSdk = 37
        versionCode = 10; versionName = "0.10.0"
        ndk.abiFilters.addAll(listOf("arm64-v8a", "x86_64"))
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    packaging.jniLibs.useLegacyPackaging = false
}
abstract class GeneratedFiles : Exec() {
    @get:OutputDirectory abstract val directory: DirectoryProperty
}
val buildRustJni = tasks.register<GeneratedFiles>("buildRustJni") {
    directory.set(layout.buildDirectory.dir("rust-jni"))
    workingDir(rootProject.projectDir.parentFile)
    commandLine("bash","android/build-native.sh",directory.get().asFile.absolutePath)
    inputs.dir(rootProject.file("../crates"))
    inputs.files(rootProject.file("../Cargo.toml"),rootProject.file("../Cargo.lock"),rootProject.file("build-native.sh"),project.file("src/main/cpp/wayfarer_jni.c"))
}
val notices=tasks.register<Copy>("copyNotices") {
    from(rootProject.file("../LICENSE"),rootProject.file("../NOTICE.md"))
    into(layout.buildDirectory.dir("notices"))
}
android.sourceSets.getByName("main").assets.srcDir(layout.buildDirectory.dir("notices"))
tasks.named("preBuild").configure { dependsOn(notices) }
androidComponents.onVariants { variant -> variant.sources.jniLibs?.addGeneratedSourceDirectory(buildRustJni,GeneratedFiles::directory) }
dependencies { implementation("org.jetbrains.kotlin:kotlin-stdlib:2.2.10") }
