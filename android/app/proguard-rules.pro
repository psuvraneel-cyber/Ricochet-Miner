# Keep Capacitor & Plugin Javascript bridge methods intact under R8 minification
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod
-keep class com.getcapacitor.** { *; }
-keepclassmembers class * extends com.getcapacitor.Plugin {
    @com.getcapacitor.PluginMethod public *;
}
-keep class com.getcapacitor.community.admob.** { *; }
-keep class com.ricochetminer.game.** { *; }

# Google Play Billing Library v8 & Play Games Services v2
-keep class com.android.billingclient.** { *; }
-keep class com.google.android.gms.games.** { *; }
-dontwarn com.android.billingclient.**
-dontwarn com.google.android.gms.games.**

# Google Mobile Ads SDK & UMP Consent SDK
-keep class com.google.android.gms.ads.** { *; }
-keep class com.google.android.ump.** { *; }
-dontwarn com.google.android.gms.ads.**
