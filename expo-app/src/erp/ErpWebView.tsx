import { forwardRef, type ComponentType, type RefAttributes } from "react";
import { Platform, Text, View } from "react-native";
import WebView, { type WebViewProps } from "react-native-webview";

const ErpWebView = forwardRef<WebView, WebViewProps>((props, ref) => {
  if (Platform.OS === "web") {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
        <Text style={{ color: "#94A3B8", textAlign: "center" }}>
          MP Unite ERP WebView is available on Android and iOS native builds.
        </Text>
      </View>
    );
  }
  const NativeWebView = WebView as unknown as ComponentType<WebViewProps & RefAttributes<WebView>>;
  return <NativeWebView ref={ref} {...props} />;
});

ErpWebView.displayName = "ErpWebView";

export default ErpWebView;
