import React from 'react';
import { act, render } from '@testing-library/react-native';
import { TabBarVisibilityProvider, useTabBarVisibility } from '../TabBarVisibilityContext';

type Api = ReturnType<typeof useTabBarVisibility>;

function setup(): { api: () => Api } {
  let latest: Api | null = null;
  const Probe = () => {
    latest = useTabBarVisibility();
    return null;
  };
  render(
    <TabBarVisibilityProvider>
      <Probe />
    </TabBarVisibilityProvider>,
  );
  return { api: () => latest as unknown as Api };
}

describe('TabBarVisibilityProvider', () => {
  test('a sheet closing over the patient chart keeps the tab bar hidden', () => {
    const { api } = setup();
    act(() => api().hideTabBar('patient-chart'));
    act(() => api().hideTabBar('sheet:vitals'));
    act(() => api().showTabBar('sheet:vitals'));
    expect(api().isTabBarVisible).toBe(false);
    act(() => api().showTabBar('patient-chart'));
    expect(api().isTabBarVisible).toBe(true);
  });

  test('a full-screen sheet on a tab screen hides and then shows it again', () => {
    const { api } = setup();
    act(() => api().hideTabBar('sheet:list'));
    expect(api().isTabBarVisible).toBe(false);
    act(() => api().showTabBar('sheet:list'));
    expect(api().isTabBarVisible).toBe(true);
  });
});
