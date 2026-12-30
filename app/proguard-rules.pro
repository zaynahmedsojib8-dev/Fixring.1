# Shizuku
-keep class rikka.shizuku.** { *; }
-keep class moe.shizuku.** { *; }
-dontwarn rikka.shizuku.**
-dontwarn moe.shizuku.**

# Room
-keep class * extends androidx.room.RoomDatabase { <init>(); }
-keep @androidx.room.Entity class *
-dontwarn androidx.room.paging.**

# Kotlin metadata used by Room / reflection-free libraries
-keepattributes *Annotation*, InnerClasses, Signature, Exceptions

# Shizuku user service: instantiated reflectively inside the Shizuku process.
-keep class com.fixring.ffsensipro.core.shell.ShellUserService { *; }
-keep class com.fixring.ffsensipro.core.shell.IRemoteShell { *; }
-keep class com.fixring.ffsensipro.core.shell.IRemoteShell$Stub { *; }
-keep class com.fixring.ffsensipro.core.shell.IRemoteShell$Stub$Proxy { *; }
-keepclassmembers class * implements android.os.IInterface { *; }
