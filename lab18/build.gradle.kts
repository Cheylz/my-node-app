import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    kotlin("jvm") version "2.2.0"
    application
    id("com.gradleup.shadow") version "9.0.0"
}

group = "ru.bbmo"
version = "1.0.0"

repositories { mavenCentral() }

dependencies {
    // OSHI даёт то, чего нет в стандартной JVM: частоты ядер, uptime, тики CPU, UID/GID
    implementation("com.github.oshi:oshi-core:6.6.5")
    // заглушка для логов SLF4J, чтобы OSHI не печатал предупреждения в консоль
    runtimeOnly("org.slf4j:slf4j-nop:2.0.16")
}

java {
    sourceCompatibility = JavaVersion.VERSION_21
    targetCompatibility = JavaVersion.VERSION_21
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_21)
    }
}

application {
    mainClass.set("lab18.OsInfoKt")
}

val jvmFlags = listOf("-Dfile.encoding=UTF-8", "--enable-native-access=ALL-UNNAMED")

fun registerLabTask(taskName: String, main: String) = tasks.register<JavaExec>(taskName) {
    group = "lab18"
    classpath = sourceSets["main"].runtimeClasspath
    mainClass.set(main)
    jvmArgs(jvmFlags)
    standardInput = System.`in`
}

registerLabTask("runTask1", "lab18.OsInfoKt")
registerLabTask("runTask2", "lab18.OsResourcesKt")
registerLabTask("runTask3", "lab18.OsNetworkKt")
registerLabTask("runTask4", "lab18.OsMonitorKt")

tasks.shadowJar {
    archiveBaseName.set("lab18")
    archiveClassifier.set("all")
    mergeServiceFiles()
    manifest {
        attributes["Main-Class"] = "lab18.OsInfoKt"
        attributes["Enable-Native-Access"] = "ALL-UNNAMED"
    }
}
