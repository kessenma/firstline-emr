// The patient chart's dictation sheet is a thin BottomSheet around VoiceDictationPanel.
// Held here: the sheet hands its props to the panel; a finished dictation closes the sheet;
// every close starts the panel again (Guided tab, help closed), as the sheet did before.
import React from 'react';
import { act, render } from '@testing-library/react-native';
import { VoiceDictationSheet } from '../VoiceDictationSheet';

const mockSheet: { onClose?: () => void; onDismissed?: () => void; visible?: boolean } = {};
jest.mock('../../../../BottomSheet', () => {
  const { View: V } = require('react-native');
  return {
    BottomSheet: (p: { visible: boolean; children: React.ReactNode; onClose: () => void; onDismissed?: () => void }) => {
      mockSheet.onClose = p.onClose;
      mockSheet.onDismissed = p.onDismissed;
      mockSheet.visible = p.visible;
      return <V>{p.children}</V>;
    },
  };
});
const mockPanel: { props?: Record<string, unknown>; mounts: number } = { mounts: 0 };
jest.mock('../VoiceDictationPanel', () => {
  const R = require('react');
  return {
    VoiceDictationPanel: (props: Record<string, unknown>) => {
      mockPanel.props = props;
      R.useEffect(() => {
        mockPanel.mounts += 1;
      }, []);
      return null;
    },
  };
});

beforeEach(() => {
  mockPanel.mounts = 0;
  mockPanel.props = undefined;
});

describe('VoiceDictationSheet', () => {
  it('hands its props to the panel and its dismiss callback to the sheet', () => {
    const props = {
      onFieldsReady: jest.fn(),
      onSaveDraft: jest.fn(),
      onPublish: jest.fn(),
      onDismissed: jest.fn(),
      initialContent: { notes: 'Made-up draft' },
    };
    render(<VoiceDictationSheet visible onClose={jest.fn()} {...props} />);
    expect(mockSheet.visible).toBe(true);
    expect(mockSheet.onDismissed).toBe(props.onDismissed);
    expect(mockPanel.props?.onFieldsReady).toBe(props.onFieldsReady);
    expect(mockPanel.props?.onSaveDraft).toBe(props.onSaveDraft);
    expect(mockPanel.props?.onPublish).toBe(props.onPublish);
    expect(mockPanel.props?.initialContent).toBe(props.initialContent);
  });

  it('a finished dictation closes the sheet and the panel starts again', () => {
    const onClose = jest.fn();
    render(<VoiceDictationSheet visible onClose={onClose} onFieldsReady={jest.fn()} />);
    expect(mockPanel.mounts).toBe(1);
    act(() => (mockPanel.props?.onFinished as () => void)());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockPanel.mounts).toBe(2);
  });

  it('closing the sheet starts the panel again', () => {
    const onClose = jest.fn();
    render(<VoiceDictationSheet visible onClose={onClose} onFieldsReady={jest.fn()} />);
    act(() => mockSheet.onClose?.());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockPanel.mounts).toBe(2);
  });
});
