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
    implementation("com.github.ajalt.clikt:clikt:4.4.0")
    testImplementation(platform("org.junit:junit-bom:5.11.4"))
    testImplementation(kotlin("test"))
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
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
    mainClass.set("cli.MainKt")
    applicationName = "my-cli"
}

tasks.test {
    useJUnitPlatform()
    jvmArgs("--enable-native-access=ALL-UNNAMED")
    testLogging {
        events("passed", "failed")
        showStandardStreams = false
    }
}


tasks.register<JavaExec>("runBasic") {
    classpath = sourceSets["main"].runtimeClasspath
    mainClass.set("basic.BasicCliKt")
    standardInput = System.`in`
}


tasks.shadowJar {
    archiveBaseName.set("my-cli")
    archiveClassifier.set("all")
    manifest {
        attributes["Main-Class"] = "cli.MainKt"
        attributes["Enable-Native-Access"] = "ALL-UNNAMED"
    }
}