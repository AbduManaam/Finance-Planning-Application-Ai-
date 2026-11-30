# App-specific R8 rules. Library rules ship with their AARs.
# Strip verbose/debug logging from release builds (no PII or money data in logs).
-assumenosideeffects class android.util.Log {
    public static int v(...);
    public static int d(...);
    public static int i(...);
}
