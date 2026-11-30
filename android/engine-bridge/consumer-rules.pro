# gomobile bindings are called from native code through JNI: keep them whole.
-keep class go.** { *; }
-keep class app.payplan.engine.** { *; }
