package com.ricochetminer.game;

import android.app.Activity;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.games.GamesSignInClient;
import com.google.android.gms.games.PlayGames;
import com.google.android.gms.games.PlayGamesSdk;
import com.google.android.gms.games.SnapshotsClient;
import com.google.android.gms.games.snapshot.Snapshot;
import com.google.android.gms.games.snapshot.SnapshotMetadataChange;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "PlayGamesCloud")
public class PlayGamesCloudPlugin extends Plugin {
    private static final String SNAPSHOT_NAME = "ricochet_miner_save_v1";
    private boolean sdkInitialized = false;

    private boolean isConfiguredAndInitialized() {
        if (getContext() == null) return false;
        String appId = getContext().getString(R.string.play_services_app_id);
        if (appId == null || !appId.trim().matches("\\d{6,}")) {
            return false;
        }
        if (!sdkInitialized) {
            try {
                PlayGamesSdk.initialize(getContext());
                sdkInitialized = true;
            } catch (Throwable ignored) {
                return false;
            }
        }
        return true;
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        if (!isConfiguredAndInitialized() || getActivity() == null) {
            JSObject ret = new JSObject();
            ret.put("configured", false);
            ret.put("signedIn", false);
            call.resolve(ret);
            return;
        }
        GamesSignInClient signInClient = PlayGames.getGamesSignInClient(getActivity());
        signInClient.isAuthenticated().addOnCompleteListener(task -> {
            boolean signedIn = task.isSuccessful() && task.getResult() != null && task.getResult().isAuthenticated();
            if (!signedIn) {
                JSObject ret = new JSObject();
                ret.put("configured", true);
                ret.put("signedIn", false);
                call.resolve(ret);
                return;
            }
            PlayGames.getPlayersClient(getActivity()).getCurrentPlayer().addOnCompleteListener(pTask -> {
                JSObject ret = new JSObject();
                ret.put("configured", true);
                ret.put("signedIn", true);
                if (pTask.isSuccessful() && pTask.getResult() != null) {
                    ret.put("playerName", pTask.getResult().getDisplayName());
                }
                call.resolve(ret);
            });
        });
    }

    @PluginMethod
    public void signIn(PluginCall call) {
        Activity activity = getActivity();
        if (!isConfiguredAndInitialized() || activity == null) {
            JSObject ret = new JSObject();
            ret.put("configured", false);
            ret.put("signedIn", false);
            call.resolve(ret);
            return;
        }
        PlayGames.getGamesSignInClient(activity).signIn().addOnCompleteListener(task -> {
            boolean signedIn = task.isSuccessful() && task.getResult() != null && task.getResult().isAuthenticated();
            if (!signedIn) {
                JSObject ret = new JSObject();
                ret.put("configured", true);
                ret.put("signedIn", false);
                call.resolve(ret);
                return;
            }
            PlayGames.getPlayersClient(activity).getCurrentPlayer().addOnCompleteListener(pTask -> {
                JSObject ret = new JSObject();
                ret.put("configured", true);
                ret.put("signedIn", true);
                if (pTask.isSuccessful() && pTask.getResult() != null) {
                    ret.put("playerName", pTask.getResult().getDisplayName());
                }
                call.resolve(ret);
            });
        });
    }

    @PluginMethod
    public void saveSnapshot(PluginCall call) {
        Activity activity = getActivity();
        String data = call.getString("data");
        String description = call.getString("description", "Ricochet Miner Cloud Save");
        final long safePlayedTimeMs = call.getData() != null
            ? Math.max(0L, call.getData().optLong("playedTimeMs", 0L))
            : 0L;
        if (!isConfiguredAndInitialized() || activity == null || data == null) {
            JSObject ret = new JSObject();
            ret.put("saved", false);
            call.resolve(ret);
            return;
        }

        PlayGames.getGamesSignInClient(activity).isAuthenticated().addOnCompleteListener(authTask -> {
            boolean signedIn = authTask.isSuccessful() && authTask.getResult() != null && authTask.getResult().isAuthenticated();
            if (!signedIn) {
                JSObject ret = new JSObject();
                ret.put("saved", false);
                call.resolve(ret);
                return;
            }
            SnapshotsClient snapshots = PlayGames.getSnapshotsClient(activity);
            snapshots.open(SNAPSHOT_NAME, true, SnapshotsClient.RESOLUTION_POLICY_MOST_RECENTLY_MODIFIED)
                .addOnCompleteListener(openTask -> {
                    if (!openTask.isSuccessful() || openTask.getResult() == null) {
                        JSObject ret = new JSObject();
                        ret.put("saved", false);
                        call.resolve(ret);
                        return;
                    }
                    Snapshot snapshot = openTask.getResult().getData();
                    if (snapshot == null) {
                        JSObject ret = new JSObject();
                        ret.put("saved", false);
                        call.resolve(ret);
                        return;
                    }
                    snapshot.getSnapshotContents().writeBytes(data.getBytes(StandardCharsets.UTF_8));
                    SnapshotMetadataChange meta = new SnapshotMetadataChange.Builder()
                        .setDescription(description)
                        .setPlayedTimeMillis(safePlayedTimeMs)
                        .build();
                    snapshots.commitAndClose(snapshot, meta)
                        .addOnSuccessListener(md -> {
                            JSObject ret = new JSObject();
                            ret.put("saved", true);
                            call.resolve(ret);
                        })
                        .addOnFailureListener(e -> {
                            JSObject ret = new JSObject();
                            ret.put("saved", false);
                            call.resolve(ret);
                        });
                });
        });
    }

    @PluginMethod
    public void loadSnapshot(PluginCall call) {
        Activity activity = getActivity();
        if (!isConfiguredAndInitialized() || activity == null) {
            JSObject ret = new JSObject();
            ret.put("data", (Object) null);
            call.resolve(ret);
            return;
        }

        PlayGames.getGamesSignInClient(activity).isAuthenticated().addOnCompleteListener(authTask -> {
            boolean signedIn = authTask.isSuccessful() && authTask.getResult() != null && authTask.getResult().isAuthenticated();
            if (!signedIn) {
                JSObject ret = new JSObject();
                ret.put("data", (Object) null);
                call.resolve(ret);
                return;
            }
            SnapshotsClient snapshots = PlayGames.getSnapshotsClient(activity);
            snapshots.open(SNAPSHOT_NAME, false, SnapshotsClient.RESOLUTION_POLICY_MOST_RECENTLY_MODIFIED)
                .addOnCompleteListener(openTask -> {
                    if (!openTask.isSuccessful() || openTask.getResult() == null) {
                        JSObject ret = new JSObject();
                        ret.put("data", (Object) null);
                        call.resolve(ret);
                        return;
                    }
                    Snapshot snapshot = openTask.getResult().getData();
                    if (snapshot == null) {
                        JSObject ret = new JSObject();
                        ret.put("data", (Object) null);
                        call.resolve(ret);
                        return;
                    }
                    try {
                        byte[] bytes = snapshot.getSnapshotContents().readFully();
                        snapshots.discardAndClose(snapshot);
                        JSObject ret = new JSObject();
                        ret.put("data", new String(bytes, StandardCharsets.UTF_8));
                        call.resolve(ret);
                    } catch (IOException e) {
                        JSObject ret = new JSObject();
                        ret.put("data", (Object) null);
                        call.resolve(ret);
                    }
                });
        });
    }
}
