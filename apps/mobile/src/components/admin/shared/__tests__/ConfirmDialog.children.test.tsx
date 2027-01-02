// ConfirmDialog with content under its message (admin parity M3: the keep-or-delete switch for a
// mission's group chat sits inside the delete confirm).
import React from 'react';
import { Switch, Text } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { ThemeProvider } from '../../../../contexts/ThemeContext';
import { ConfirmDialog } from '../ConfirmDialog';

describe('ConfirmDialog children', () => {
  it('draws them under the message, and keeps the buttons working', () => {
    const onConfirm = jest.fn();
    const onToggle = jest.fn();
    const screen = render(
      <ThemeProvider>
        <ConfirmDialog visible title="Delete Mission" message="Delete it?" onConfirm={onConfirm} onCancel={jest.fn()} confirmLabel="Delete now">
          <Text>Group Chat</Text>
          <Switch value accessibilityLabel="Archive chat" onValueChange={onToggle} />
        </ConfirmDialog>
      </ThemeProvider>,
    );
    expect(screen.getByText('Group Chat')).toBeTruthy();
    fireEvent(screen.getByLabelText('Archive chat'), 'valueChange', false);
    expect(onToggle).toHaveBeenCalledWith(false);
    fireEvent.press(screen.getAllByText('Delete now')[0]);
    expect(onConfirm).toHaveBeenCalled();
  });

  it('draws nothing extra without them', () => {
    const screen = render(
      <ThemeProvider>
        <ConfirmDialog visible title="T" message="M" onConfirm={jest.fn()} onCancel={jest.fn()} />
      </ThemeProvider>,
    );
    expect(screen.queryByText('Group Chat')).toBeNull();
  });
});
