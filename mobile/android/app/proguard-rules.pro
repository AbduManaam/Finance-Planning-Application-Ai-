# Add project specific ProGuard rules here.
# By default, the flags in this file are appended to flags specified
# in /usr/local/Cellar/android-sdk/24.3.3/tools/proguard/proguard-android.txt
# You can edit the include path and order by changing the proguardFiles
# directive in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# Add any project specific keep options here:

# gomobile bindings are called from native code through JNI: keep them whole.
-keep class go.** { *; }
-keep class app.payplan.engine.** { *; }

# Credential Manager finds its Play services provider by reflection (FR-1).
-if class androidx.credentials.CredentialManager
-keep class androidx.credentials.playservices.** {
  *;
}

# CameraX + bundled ML Kit QR scanner (FR-68): keep Camera2 initializer, barcode options/client,
# and ML Kit / Firebase ComponentRegistrar no-arg constructors under R8 full mode.
-keep class androidx.camera.camera2.Camera2Config$DefaultProvider { *; }
-keep class com.google.mlkit.vision.barcode.** { *; }
-keep class * implements com.google.firebase.components.ComponentRegistrar {
  <init>();
  java.util.List getComponents();
}
