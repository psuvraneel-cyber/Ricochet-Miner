package com.ricochetminer.game;

import android.app.Activity;
import androidx.annotation.NonNull;
import com.android.billingclient.api.AcknowledgePurchaseParams;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.PurchasesUpdatedListener;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Collections;
import java.util.List;

@CapacitorPlugin(name = "PlayBilling")
public class PlayBillingPlugin extends Plugin implements PurchasesUpdatedListener {
    private static final String SKU_REMOVE_ADS = "remove_ads";

    private BillingClient billingClient;
    private PluginCall pendingPurchaseCall;
    private ProductDetails cachedRemoveAdsDetails;

    @Override
    public void load() {
        super.load();
        ensureClient();
    }

    @Override
    protected void handleOnDestroy() {
        if (billingClient != null) {
            billingClient.endConnection();
            billingClient = null;
        }
        super.handleOnDestroy();
    }

    private synchronized BillingClient ensureClient() {
        if (billingClient == null && getContext() != null) {
            PendingPurchasesParams pendingParams = PendingPurchasesParams.newBuilder()
                .enableOneTimeProducts()
                .build();
            billingClient = BillingClient.newBuilder(getContext())
                .setListener(this)
                .enablePendingPurchases(pendingParams)
                .enableAutoServiceReconnection()
                .build();
        }
        return billingClient;
    }

    private interface ConnectedCallback {
        void onReady(BillingClient client);
        void onUnavailable(String reason);
    }

    private void withConnectedClient(ConnectedCallback cb) {
        BillingClient client = ensureClient();
        if (client == null) {
            cb.onUnavailable("Billing client unavailable");
            return;
        }
        if (client.isReady()) {
            cb.onReady(client);
            return;
        }
        client.startConnection(new BillingClientStateListener() {
            @Override
            public void onBillingSetupFinished(@NonNull BillingResult result) {
                if (result.getResponseCode() == BillingClient.BillingResponseCode.OK) {
                    cb.onReady(client);
                } else {
                    cb.onUnavailable(result.getDebugMessage());
                }
            }

            @Override
            public void onBillingServiceDisconnected() {
                // enableAutoServiceReconnection handles reconnection automatically
            }
        });
    }

    private void queryRemoveAdsDetails(BillingClient client, ProductDetailsResultCb cb) {
        QueryProductDetailsParams.Product product = QueryProductDetailsParams.Product.newBuilder()
            .setProductId(SKU_REMOVE_ADS)
            .setProductType(BillingClient.ProductType.INAPP)
            .build();
        QueryProductDetailsParams params = QueryProductDetailsParams.newBuilder()
            .setProductList(Collections.singletonList(product))
            .build();
        client.queryProductDetailsAsync(params, (billingResult, queryResult) -> {
            if (billingResult.getResponseCode() == BillingClient.BillingResponseCode.OK && queryResult != null) {
                List<ProductDetails> list = queryResult.getProductDetailsList();
                if (list != null) {
                    for (ProductDetails pd : list) {
                        if (SKU_REMOVE_ADS.equals(pd.getProductId())) {
                            cachedRemoveAdsDetails = pd;
                            cb.onResult(pd);
                            return;
                        }
                    }
                }
            }
            cb.onResult(null);
        });
    }

    private interface ProductDetailsResultCb {
        void onResult(ProductDetails details);
    }

    private interface OwnershipCb {
        void onResult(boolean owned, boolean checked);
    }

    private void checkRemoveAdsOwnership(BillingClient client, OwnershipCb cb) {
        QueryPurchasesParams params = QueryPurchasesParams.newBuilder()
            .setProductType(BillingClient.ProductType.INAPP)
            .build();
        client.queryPurchasesAsync(params, (billingResult, purchases) -> {
            if (billingResult.getResponseCode() != BillingClient.BillingResponseCode.OK || purchases == null) {
                cb.onResult(false, false);
                return;
            }
            boolean owned = false;
            for (Purchase p : purchases) {
                if (p.getPurchaseState() == Purchase.PurchaseState.PURCHASED && p.getProducts().contains(SKU_REMOVE_ADS)) {
                    acknowledgeIfNeeded(client, p);
                    owned = true;
                }
            }
            cb.onResult(owned, true);
        });
    }

    private void acknowledgeIfNeeded(BillingClient client, Purchase purchase) {
        if (purchase.isAcknowledged()) return;
        AcknowledgePurchaseParams ackParams = AcknowledgePurchaseParams.newBuilder()
            .setPurchaseToken(purchase.getPurchaseToken())
            .build();
        client.acknowledgePurchase(ackParams, result -> {});
    }

    @PluginMethod
    public void getRemoveAdsInfo(PluginCall call) {
        withConnectedClient(new ConnectedCallback() {
            @Override
            public void onReady(BillingClient client) {
                checkRemoveAdsOwnership(client, (owned, checked) -> {
                    queryRemoveAdsDetails(client, details -> {
                        JSObject ret = new JSObject();
                        ret.put("available", details != null);
                        ret.put("owned", owned);
                        ret.put("checked", checked);
                        if (details != null && details.getOneTimePurchaseOfferDetails() != null) {
                            ret.put("priceString", details.getOneTimePurchaseOfferDetails().getFormattedPrice());
                        } else {
                            ret.put("priceString", "$1.99");
                        }
                        call.resolve(ret);
                    });
                });
            }

            @Override
            public void onUnavailable(String reason) {
                JSObject ret = new JSObject();
                ret.put("available", false);
                ret.put("owned", false);
                ret.put("checked", false);
                ret.put("priceString", "$1.99");
                call.resolve(ret);
            }
        });
    }

    @PluginMethod
    public void purchaseRemoveAds(PluginCall call) {
        if (pendingPurchaseCall != null) {
            call.reject("Purchase already in progress");
            return;
        }
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity unavailable");
            return;
        }

        withConnectedClient(new ConnectedCallback() {
            @Override
            public void onReady(BillingClient client) {
                Runnable launchFlow = () -> {
                    ProductDetails details = cachedRemoveAdsDetails;
                    if (details == null) {
                        JSObject ret = new JSObject();
                        ret.put("purchased", false);
                        ret.put("error", "Product not available in Play Console yet");
                        call.resolve(ret);
                        return;
                    }
                    BillingFlowParams.ProductDetailsParams pdParams = BillingFlowParams.ProductDetailsParams.newBuilder()
                        .setProductDetails(details)
                        .build();
                    BillingFlowParams flowParams = BillingFlowParams.newBuilder()
                        .setProductDetailsParamsList(Collections.singletonList(pdParams))
                        .build();

                    pendingPurchaseCall = call;
                    activity.runOnUiThread(() -> {
                        BillingResult launchRes = client.launchBillingFlow(activity, flowParams);
                        int code = launchRes.getResponseCode();
                        if (code == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED) {
                            PluginCall active = pendingPurchaseCall;
                            pendingPurchaseCall = null;
                            checkRemoveAdsOwnership(client, (owned, _c) -> {
                                if (active != null) {
                                    JSObject ret = new JSObject();
                                    ret.put("purchased", owned);
                                    ret.put("alreadyOwned", owned);
                                    active.resolve(ret);
                                }
                            });
                        } else if (code != BillingClient.BillingResponseCode.OK) {
                            PluginCall active = pendingPurchaseCall;
                            pendingPurchaseCall = null;
                            if (active != null) {
                                JSObject ret = new JSObject();
                                ret.put("purchased", false);
                                ret.put("canceled", code == BillingClient.BillingResponseCode.USER_CANCELED);
                                ret.put("error", launchRes.getDebugMessage());
                                active.resolve(ret);
                            }
                        }
                    });
                };

                if (cachedRemoveAdsDetails != null) {
                    launchFlow.run();
                } else {
                    queryRemoveAdsDetails(client, _pd -> launchFlow.run());
                }
            }

            @Override
            public void onUnavailable(String reason) {
                JSObject ret = new JSObject();
                ret.put("purchased", false);
                ret.put("error", reason);
                call.resolve(ret);
            }
        });
    }

    @PluginMethod
    public void restoreRemoveAds(PluginCall call) {
        withConnectedClient(new ConnectedCallback() {
            @Override
            public void onReady(BillingClient client) {
                checkRemoveAdsOwnership(client, (owned, checked) -> {
                    JSObject ret = new JSObject();
                    ret.put("owned", owned);
                    ret.put("checked", checked);
                    call.resolve(ret);
                });
            }

            @Override
            public void onUnavailable(String reason) {
                JSObject ret = new JSObject();
                ret.put("owned", false);
                ret.put("checked", false);
                ret.put("error", reason);
                call.resolve(ret);
            }
        });
    }

    @Override
    public void onPurchasesUpdated(@NonNull BillingResult billingResult, List<Purchase> purchases) {
        PluginCall active = pendingPurchaseCall;
        pendingPurchaseCall = null;
        if (active == null) return;

        int code = billingResult.getResponseCode();
        if (code == BillingClient.BillingResponseCode.OK && purchases != null) {
            boolean purchased = false;
            boolean pending = false;
            BillingClient client = ensureClient();
            for (Purchase p : purchases) {
                if (p.getProducts().contains(SKU_REMOVE_ADS)) {
                    if (p.getPurchaseState() == Purchase.PurchaseState.PURCHASED) {
                        if (client != null) acknowledgeIfNeeded(client, p);
                        purchased = true;
                    } else if (p.getPurchaseState() == Purchase.PurchaseState.PENDING) {
                        pending = true;
                    }
                }
            }
            JSObject ret = new JSObject();
            ret.put("purchased", purchased);
            ret.put("pending", pending);
            active.resolve(ret);
            return;
        }

        if (code == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED && billingClient != null) {
            checkRemoveAdsOwnership(billingClient, (owned, _c) -> {
                JSObject ret = new JSObject();
                ret.put("purchased", owned);
                ret.put("alreadyOwned", owned);
                active.resolve(ret);
            });
            return;
        }

        JSObject ret = new JSObject();
        ret.put("purchased", false);
        ret.put("canceled", code == BillingClient.BillingResponseCode.USER_CANCELED);
        if (code != BillingClient.BillingResponseCode.USER_CANCELED) {
            ret.put("error", billingResult.getDebugMessage());
        }
        active.resolve(ret);
    }
}
