/**
 * @format
 */

// First on purpose: in a release build console.log, .info and .debug do nothing from here
// on (console.warn and console.error stay). Modules write lines while they load, so this
// has to run before the imports below.
import './src/utils/quietConsole';
import 'react-native-get-random-values';
// Hermes ships no TextEncoder/TextDecoder, and livekit-client constructs both
// unguarded at module scope (9 and 4 sites respectively as of 2.21.0). Without
// this the very next import throws "Property 'TextDecoder' doesn't exist" and
// the app never boots. Must precede the @livekit/react-native import below.
import 'fast-text-encoding';
import 'react-native-gesture-handler';
import { registerGlobals as registerLiveKitGlobals } from '@livekit/react-native';
import { AppRegistry } from 'react-native';
import App from './App';
import { installNoticeBackgroundHandler } from './src/services/noticeTaps';

// Installs the WebRTC globals (RTCPeerConnection, mediaDevices, MediaStream…)
// that livekit-client expects to find on `window`. Must run before any call
// code loads, hence here rather than in the video-call feature.
registerLiveKitGlobals();

// Enable console.log capture for MCP debugging (only in dev)
if (__DEV__) {
  try {
    const { enableConsoleCapture } = require('./mcp-client');
    enableConsoleCapture();
  } catch (e) {
    // MCP client not available, skip
  }
}

// notifee's background press handler is registered here, at load, as notifee asks. Taps on
// pushes and foreground presses are heard from App (installNoticeTaps).
installNoticeBackgroundHandler();

AppRegistry.registerComponent('FajrEMR', () => App);

// MedGemma on the phone, test builds only (docs/features/medgemma/on-device-d1.md): a measurement
// request the test tools left in the model folder runs once, a few seconds after start
// (src/services/medgemmaOnDevice/bench.ts). Required late, so llama.rn loads only then.
if (require('./src/services/medgemmaOnDevice/deviceBridge').onDeviceBetaEnabled()) {
  setTimeout(() => {
    require('./src/services/medgemmaOnDevice/bench')
      .maybeRunBench()
      .catch(() => undefined);
  }, 3000);
}
