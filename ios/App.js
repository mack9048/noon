// Noon Learn for iPhone and iPad: the Noon Learn web app (www.noonlearn.com) opened full screen,
// the same way the Android app does it. Links to other websites open in Safari.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import NetInfo from '@react-native-community/netinfo';
import { WebView } from 'react-native-webview';

const START_URL = 'https://www.noonlearn.com/login';

// Pages on these sites stay inside the app. Everything else opens in Safari.
const OWN_HOSTS = ['noonlearn.com', 'noonbuds.com', 'noonapi.macadz.com'];

const TEAL = '#0B5166';

SplashScreen.preventAutoHideAsync().catch(() => {});

function hostOf(url) {
  const m = /^https?:\/\/([^/:?#]+)/i.exec(url || '');
  return m ? m[1].toLowerCase() : '';
}

function isOwn(url) {
  const h = hostOf(url);
  return OWN_HOSTS.some((d) => h === d || h.endsWith('.' + d));
}

function openOutside(url) {
  Linking.openURL(url).catch(() => {});
}

export default function App() {
  const web = useRef(null);
  const [offline, setOffline] = useState(false);
  const [failed, setFailed] = useState(false);
  const [key, setKey] = useState(0);

  useEffect(() => {
    return NetInfo.addEventListener((s) => setOffline(s.isConnected === false));
  }, []);

  const retry = useCallback(() => {
    setFailed(false);
    setKey((k) => k + 1);
  }, []);

  // Decide whether a page loads inside the app or opens elsewhere.
  const shouldLoad = useCallback((req) => {
    const url = req.url || '';
    if (/^(about:|blob:|data:|file:)/i.test(url)) return true;
    if (!/^https?:/i.test(url)) {
      // tel:, mailto:, whatsapp:, itms-apps: and the like.
      openOutside(url);
      return false;
    }
    // Games, PDFs and videos inside a page always load.
    if (req.isTopFrame === false) return true;
    if (isOwn(url)) return true;
    // A link the person tapped that leaves Noon Learn opens in Safari.
    if (req.navigationType === 'click') {
      openOutside(url);
      return false;
    }
    return true;
  }, []);

  // Links that ask for a new window (target="_blank", window.open).
  const onOpenWindow = useCallback((e) => {
    const url = e.nativeEvent.targetUrl;
    if (!url) return;
    if (isOwn(url)) {
      web.current?.injectJavaScript(`window.location.href = ${JSON.stringify(url)}; true;`);
    } else {
      openOutside(url);
    }
  }, []);

  const showError = offline || failed;

  // Never leave the splash screen up: hide it on an error screen, and after 8 seconds at most.
  useEffect(() => {
    if (showError) SplashScreen.hideAsync().catch(() => {});
  }, [showError]);
  useEffect(() => {
    const t = setTimeout(() => SplashScreen.hideAsync().catch(() => {}), 8000);
    return () => clearTimeout(t);
  }, []);

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <SafeAreaView style={styles.page} edges={['top', 'left', 'right']}>
        {showError ? (
          <View style={styles.center}>
            <Image source={require('./assets/icon.png')} style={styles.logo} />
            <Text style={styles.title}>No internet connection</Text>
            <Text style={styles.body}>Noon Learn needs the internet. Check your Wi-Fi or mobile data and try again.</Text>
            <Pressable accessibilityRole="button" onPress={retry} style={styles.button}>
              <Text style={styles.buttonText}>Try again</Text>
            </Pressable>
          </View>
        ) : (
          <WebView
            key={key}
            ref={web}
            source={{ uri: START_URL }}
            style={styles.page}
            originWhitelist={['*']}
            applicationNameForUserAgent="NoonLearnApp/iOS"
            sharedCookiesEnabled
            domStorageEnabled
            javaScriptEnabled
            allowsBackForwardNavigationGestures
            allowsInlineMediaPlayback
            allowsFullscreenVideo
            allowsAirPlayForMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            mediaCapturePermissionGrantType="grantIfSameHostElsePrompt"
            allowsLinkPreview={false}
            pullToRefreshEnabled
            setSupportMultipleWindows
            javaScriptCanOpenWindowsAutomatically
            automaticallyAdjustContentInsets={false}
            contentInsetAdjustmentBehavior="never"
            decelerationRate="normal"
            onShouldStartLoadWithRequest={shouldLoad}
            onOpenWindow={onOpenWindow}
            onLoadEnd={() => SplashScreen.hideAsync().catch(() => {})}
            onError={() => {
              SplashScreen.hideAsync().catch(() => {});
              setFailed(true);
            }}
            onContentProcessDidTerminate={() => web.current?.reload()}
            startInLoadingState
            renderLoading={() => (
              <View style={[StyleSheet.absoluteFill, styles.center]}>
                <ActivityIndicator size="large" color={TEAL} />
              </View>
            )}
          />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#FFFFFF' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, backgroundColor: '#FFFFFF' },
  logo: { width: 96, height: 96, marginBottom: 18 },
  title: { fontSize: 20, fontWeight: '700', color: TEAL, marginBottom: 8, textAlign: 'center' },
  body: { fontSize: 15, color: '#4A5A63', textAlign: 'center', lineHeight: 21, marginBottom: 22 },
  button: { backgroundColor: TEAL, paddingHorizontal: 28, paddingVertical: 13, borderRadius: 24 },
  buttonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
});
