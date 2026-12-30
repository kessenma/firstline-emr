// TranslationServiceView: the cache hit rate is already a percentage. The service sends
// hits / total * 100, rounded (apps/translation-service/app.py, /cache/stats); the screen
// multiplied it by 100 again, so 75 % showed as "7500.0%".
import React from 'react';
import { render } from '@testing-library/react-native';

const mockVm = {
  healthData: null,
  cacheStats: { cache_size: 4, max_size: 1000, hits: 3, misses: 1, evictions: 0, hit_rate: 75 },
  testHistory: [],
  isLoading: false,
  isRefreshing: false,
  isTestingTranslation: false,
  isClearingCache: false,
  error: null,
  autoRefresh: false,
  toggleAutoRefresh: jest.fn(),
  lastChecked: null,
  refreshHealth: jest.fn(),
  clearCache: jest.fn(),
  testTranslation: jest.fn(),
  clearTestHistory: jest.fn(),
  formatUptime: () => '1m',
  getStatusColor: () => '#000000',
};

jest.mock('../../../../../viewModels/admin/useTranslationServiceViewModel', () => ({
  useTranslationServiceViewModel: () => mockVm,
}));
jest.mock('../../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../../utils/colors').lightColors,
}));

jest.mock('../../../../ui', () => {
  const { View } = require('react-native');
  const Pass = ({ children }: { children?: React.ReactNode }) => <View>{children}</View>;
  return { Card: Pass, CardContent: Pass, CardHeader: Pass };
});

import TranslationServiceView from '../TranslationServiceView';

describe('TranslationServiceView cache hit rate', () => {
  it('shows the percentage as the service sends it', () => {
    const view = render(<TranslationServiceView />);
    expect(view.queryByText('75.0%') !== null).toBe(true);
    expect(view.queryByText('7500.0%') === null).toBe(true);
  });
});
