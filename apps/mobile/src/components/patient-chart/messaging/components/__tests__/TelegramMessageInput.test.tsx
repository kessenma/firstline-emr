// The patient chat's input: camera, gallery and recorder as usual, and "Use a sample" in
// the demo only. The bubble: the demo label on what the visitor tried.

jest.mock('react-native-image-picker', () => ({
  launchCamera: jest.fn(),
  launchImageLibrary: jest.fn(),
}));

jest.mock('../../../notes/voice-dictation/useAudioRecorder', () => {
  const state = {
    startRecording: jest.fn(async () => true),
    stopRecording: jest.fn(async () => new Float32Array(0)),
    error: null as string | null,
  };
  return {
    __state: state,
    useAudioRecorder: () => ({
      isRecording: false,
      duration: 0,
      audioLevel: 0,
      startRecording: state.startRecording,
      stopRecording: state.stopRecording,
      error: state.error,
    }),
  };
});

jest.mock('../../../../../utils/audioFileUtils', () => ({ saveRecordingToFile: jest.fn() }));

jest.mock('../../../../../hooks/useOrgProfile', () => {
  const state = { isDemo: false };
  return { __state: state, useIsDemo: () => state.isDemo };
});

jest.mock('../../../../../services/OrgProfileService', () => ({
  orgProfileStore: { isDemo: jest.fn(() => false) },
}));

jest.mock('@dr.pogodin/react-native-fs', () => ({
  CachesDirectoryPath: '/caches',
  mkdir: jest.fn(async () => undefined),
  copyFileRes: jest.fn(async () => undefined),
}));

// The bubble's content (image, audio player) is not what these tests are about.
jest.mock('../MessageRenderer', () => ({ MessageRenderer: () => null }));

import React from 'react';
import { Alert, Image } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import { ThemeProvider } from '../../../../../contexts/ThemeContext';
import type { TelegramMessage } from '../../utils/telegramTypes';
import { MessageBubble } from '../MessageBubble';
import { TelegramMessageInput } from '../TelegramMessageInput';

const demo = jest.requireMock('../../../../../hooks/useOrgProfile').__state as { isDemo: boolean };
const recorder = jest.requireMock('../../../notes/voice-dictation/useAudioRecorder').__state as {
  startRecording: jest.Mock;
  error: string | null;
};
const camera = launchCamera as jest.Mock;
const gallery = launchImageLibrary as jest.Mock;

const wrapper = ({ children }: { children: React.ReactNode }) => <ThemeProvider>{children}</ThemeProvider>;

const SAMPLE_PHOTO = 'file:///app/assets/src/assets/demo/demo-sample-photo.jpg';
const SAMPLE_VOICE = 'file:///app/assets/src/assets/demo/demo-sample-voice-note.m4a';

let alert: jest.SpyInstance;
let onSendImage: jest.Mock;
let onSendAudio: jest.Mock;

function renderInput() {
  const view = render(
    <TelegramMessageInput
      value=""
      onChangeText={() => {}}
      onSendText={() => {}}
      onSendImage={onSendImage}
      onSendAudio={onSendAudio}
    />,
    { wrapper },
  );
  // The first button of the input row opens the camera / gallery / audio options.
  fireEvent.press(view.UNSAFE_getAllByType(require('react-native').TouchableOpacity)[0]);
  return view;
}

beforeEach(() => {
  jest.clearAllMocks();
  demo.isDemo = false;
  recorder.error = null;
  recorder.startRecording.mockResolvedValue(true);
  onSendImage = jest.fn();
  onSendAudio = jest.fn();
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  // What a release build on an iPhone reports for the two bundled samples.
  jest.spyOn(Image, 'resolveAssetSource').mockImplementation((asset: any) => ({
    uri: String(asset?.testUri ?? '').includes('voice') ? SAMPLE_VOICE : SAMPLE_PHOTO,
    width: 1,
    height: 1,
    scale: 1,
  }));
});

afterEach(() => jest.restoreAllMocks());

describe('outside the demo', () => {
  it('offers the camera, the gallery and the recorder, and no sample', () => {
    const { getByText, queryByText, queryByLabelText } = renderInput();

    expect(getByText('Camera')).toBeTruthy();
    expect(getByText('Gallery')).toBeTruthy();
    expect(getByText('Audio')).toBeTruthy();
    expect(queryByText('Use a sample')).toBeNull();
    expect(queryByLabelText('Use a sample photo')).toBeNull();
    expect(queryByLabelText('Use a sample voice note')).toBeNull();
  });

  it('hands a camera photo to the chat', async () => {
    camera.mockResolvedValue({ assets: [{ uri: 'file:///tmp/camera/shot.jpg' }] });
    const { getByText } = renderInput();

    await act(async () => {
      fireEvent.press(getByText('Camera'));
    });

    expect(camera).toHaveBeenCalledWith({ mediaType: 'photo', quality: 0.8, cameraType: 'back', saveToPhotos: false });
    expect(onSendImage).toHaveBeenCalledWith('file:///tmp/camera/shot.jpg');
  });
});

describe('in the demo', () => {
  beforeEach(() => {
    demo.isDemo = true;
  });

  it('opens the camera as usual: no "Not available in the demo"', async () => {
    camera.mockResolvedValue({ assets: [{ uri: 'file:///tmp/camera/shot.jpg' }] });
    const { getByText } = renderInput();

    await act(async () => {
      fireEvent.press(getByText('Camera'));
    });

    expect(camera).toHaveBeenCalledWith({ mediaType: 'photo', quality: 0.8, cameraType: 'back', saveToPhotos: false });
    expect(onSendImage).toHaveBeenCalledWith('file:///tmp/camera/shot.jpg');
    expect(alert).not.toHaveBeenCalled();
  });

  it('opens the gallery and starts the recorder as usual', async () => {
    gallery.mockResolvedValue({ assets: [{ uri: 'file:///tmp/picked/a.jpg', fileSize: 1000 }] });
    const first = renderInput();
    await act(async () => {
      fireEvent.press(first.getByText('Gallery'));
    });
    expect(gallery).toHaveBeenCalledWith({ mediaType: 'photo', quality: 0.8, selectionLimit: 1 });
    expect(onSendImage).toHaveBeenCalledWith('file:///tmp/picked/a.jpg');
    first.unmount();

    const second = renderInput();
    await act(async () => {
      fireEvent.press(second.getByText('Audio'));
    });
    expect(recorder.startRecording).toHaveBeenCalledTimes(1);
    expect(alert).not.toHaveBeenCalled();
  });

  it('"Use a sample" attaches the bundled photo without the camera or the gallery', () => {
    const { getByText, getByLabelText } = renderInput();
    expect(getByText('Use a sample')).toBeTruthy();

    fireEvent.press(getByLabelText('Use a sample photo'));

    expect(onSendImage).toHaveBeenCalledWith(SAMPLE_PHOTO);
    expect(camera).not.toHaveBeenCalled();
    expect(gallery).not.toHaveBeenCalled();
    expect(recorder.startRecording).not.toHaveBeenCalled();
  });

  it('"Use a sample" attaches the bundled voice note without the microphone', async () => {
    const { getByLabelText } = renderInput();

    await act(async () => {
      fireEvent.press(getByLabelText('Use a sample voice note'));
    });

    await waitFor(() => expect(onSendAudio).toHaveBeenCalledWith(SAMPLE_VOICE, 8));
    expect(recorder.startRecording).not.toHaveBeenCalled();
    expect(camera).not.toHaveBeenCalled();
    expect(gallery).not.toHaveBeenCalled();
  });

  it('with camera access refused: the usual message, and the sample still works', async () => {
    camera.mockResolvedValue({ errorCode: 'permission', errorMessage: 'denied' });
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const { getByText, getByLabelText } = renderInput();

    await act(async () => {
      fireEvent.press(getByText('Camera'));
    });
    expect(alert).toHaveBeenCalledWith('Error', 'Failed to take photo. Please try again.');
    expect(onSendImage).not.toHaveBeenCalled();

    fireEvent.press(getByLabelText('Use a sample photo'));
    expect(onSendImage).toHaveBeenCalledWith(SAMPLE_PHOTO);
    expect(camera).toHaveBeenCalledTimes(1);
  });

  it("with microphone access refused: the recorder's own message, and the sample still works", async () => {
    recorder.startRecording.mockResolvedValue(false);
    recorder.error = 'Microphone permission denied';
    const view = renderInput();

    await act(async () => {
      fireEvent.press(view.getByText('Audio'));
    });
    expect(view.getByText('Microphone permission denied')).toBeTruthy();
    expect(onSendAudio).not.toHaveBeenCalled();

    // The options closed when recording was asked for: open them again.
    fireEvent.press(view.UNSAFE_getAllByType(require('react-native').TouchableOpacity)[0]);
    await act(async () => {
      fireEvent.press(view.getByLabelText('Use a sample voice note'));
    });
    await waitFor(() => expect(onSendAudio).toHaveBeenCalledWith(SAMPLE_VOICE, 8));
    expect(recorder.startRecording).toHaveBeenCalledTimes(1);
  });

  it('says so when a sample cannot be opened', () => {
    (Image.resolveAssetSource as unknown as jest.Mock).mockReturnValue(undefined);
    const { getByLabelText } = renderInput();

    fireEvent.press(getByLabelText('Use a sample photo'));

    expect(alert).toHaveBeenCalledWith("The sample couldn't be opened.");
    expect(onSendImage).not.toHaveBeenCalled();
  });
});

describe('the message bubble', () => {
  const LABEL = 'Demo: kept on this device, not uploaded';
  const message = (overrides: Partial<TelegramMessage>): TelegramMessage => ({
    _id: 'm-1',
    text: 'Image',
    sender: 'Dana Reviewer',
    timestamp: new Date('2026-12-15T10:00:00Z'),
    isSelf: true,
    type: 'image',
    ...overrides,
  });

  it('shows the label on a photo or voice note the visitor tried', () => {
    const { getByText } = render(
      <MessageBubble message={message({ signedUrl: 'file:///caches/demo-media/a.jpg', demoLocal: true })} />,
      { wrapper },
    );
    expect(getByText(LABEL)).toBeTruthy();
  });

  it('shows no label on an ordinary message', () => {
    const { queryByText } = render(
      <MessageBubble message={message({ mediaUrl: 'prod/telegram/knee.jpg' })} />,
      { wrapper },
    );
    expect(queryByText(LABEL)).toBeNull();
  });
});
