// apps/mobile/src/viewModels/admin/useMedOrdersViewModel.ts
// Admin → Medical Orders: requests for unavailable medications from the local database, and
// their CSV and PDF exports. What an order holds and why: utils/admin/medOrders.ts.
import { useState, useEffect, useCallback, useMemo } from 'react';
import { Alert, Platform, Share } from 'react-native';
import { TemporaryDirectoryPath, writeFile, unlink } from '@dr.pogodin/react-native-fs';
import ReactNativeBlobUtil from 'react-native-blob-util';
import { powerSyncService } from '../../services/powersync/PowerSyncService';
import {
  MED_ORDERS_SQL,
  filterMedOrders,
  medOrderFromRow,
  medOrdersCsv,
  medOrdersCsvFileName,
  medOrdersPdfReport,
  saveCsvFile,
  type AdminMedOrder,
  type MedOrderRow,
} from '../../utils/admin/medOrders';
import { errorForLog } from '../../utils/logSafe';

export type { AdminMedOrder } from '../../utils/admin/medOrders';

export interface UseMedOrdersViewModel {
  orders: AdminMedOrder[];
  filteredOrders: AdminMedOrder[];
  isLoading: boolean;
  isRefreshing: boolean;
  isExporting: boolean;
  error: string | null;
  searchQuery: string;
  selectedOrder: AdminMedOrder | null;
  totalCount: number;

  fetchOrders: () => Promise<void>;
  refreshOrders: () => Promise<void>;
  setSearchQuery: (query: string) => void;
  selectOrder: (order: AdminMedOrder | null) => void;
  /** The orders the screen lists (search applied) as a CSV file. */
  exportOrders: () => Promise<void>;
  exportOrder: (orderId: string) => Promise<void>;
  /**
   * The listed orders as a PDF with the CSV's columns. `namesAsInitials`: the organisation
   * keeps patient names out of screenshots (pdfShowsInitials in utils/patientNameScreens.ts).
   */
  exportPdf: (namesAsInitials: boolean) => Promise<void>;
}

const SAVED_TO_DOWNLOADS = 'The CSV file is in Downloads.';

async function shareCsv(orders: readonly AdminMedOrder[]): Promise<void> {
  const name = medOrdersCsvFileName(new Date());
  const outcome = await saveCsvFile(name, medOrdersCsv(orders), {
    platform: Platform.OS,
    tempDir: TemporaryDirectoryPath,
    writeFile: (path, text) => writeFile(path, text, 'utf8'),
    removeFile: (path) => unlink(path),
    shareFile: async (path) => {
      await Share.share({ url: `file://${path}` });
    },
    saveToDownloads: async (path, fileName) => {
      await ReactNativeBlobUtil.MediaCollection.copyToMediaStore(
        { name: fileName, parentFolder: '', mimeType: 'text/csv' },
        'Download',
        path,
      );
    },
    shareText: async (text) => {
      await Share.share({ message: text });
    },
  });
  if (outcome === 'downloads') Alert.alert('Exported', SAVED_TO_DOWNLOADS);
}

export const useMedOrdersViewModel = (): UseMedOrdersViewModel => {
  const [orders, setOrders] = useState<AdminMedOrder[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<AdminMedOrder | null>(null);

  const fetchOrders = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const rows = await powerSyncService.query<MedOrderRow>(MED_ORDERS_SQL);
      setOrders(rows.map(medOrderFromRow));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load the medical orders');
      console.error('Fetch orders error:', errorForLog(err));
    } finally {
      setIsLoading(false);
    }
  }, []);

  const refreshOrders = useCallback(async () => {
    setIsRefreshing(true);
    await fetchOrders();
    setIsRefreshing(false);
  }, [fetchOrders]);

  const filteredOrders = useMemo(() => filterMedOrders(orders, searchQuery), [orders, searchQuery]);

  const selectOrder = useCallback((order: AdminMedOrder | null) => {
    setSelectedOrder(order);
  }, []);

  const runExport = useCallback(async (list: readonly AdminMedOrder[]) => {
    if (list.length === 0) {
      Alert.alert('Nothing to export', 'No orders are listed.');
      return;
    }
    setIsExporting(true);
    try {
      await shareCsv(list);
    } catch (err) {
      console.error('Export error:', errorForLog(err));
      Alert.alert('Export failed', 'The CSV file could not be made.');
    } finally {
      setIsExporting(false);
    }
  }, []);

  const exportOrders = useCallback(() => runExport(filteredOrders), [runExport, filteredOrders]);

  const exportPdf = useCallback(
    async (namesAsInitials: boolean) => {
      if (filteredOrders.length === 0) {
        Alert.alert('Nothing to export', 'No orders are listed.');
        return;
      }
      setIsExporting(true);
      try {
        // Loaded on use: it brings the PDF maker and file-system modules (utils/admin/sharePdfFile.ts).
        const { sharePdfReport } =
          require('../../utils/admin/sharePdfFile') as typeof import('../../utils/admin/sharePdfFile');
        await sharePdfReport(
          medOrdersPdfReport(filteredOrders, { madeAt: new Date(), namesAsInitials, searchQuery }),
        );
      } catch (err) {
        console.error('PDF export error:', errorForLog(err));
        Alert.alert('Export failed', 'The PDF file could not be made.');
      } finally {
        setIsExporting(false);
      }
    },
    [filteredOrders, searchQuery],
  );

  const exportOrder = useCallback(
    async (orderId: string) => {
      const order = orders.find((o) => o.id === orderId);
      if (!order) {
        Alert.alert('Error', 'Order not found');
        return;
      }
      await runExport([order]);
    },
    [orders, runExport],
  );

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  return {
    orders,
    filteredOrders,
    isLoading,
    isRefreshing,
    isExporting,
    error,
    searchQuery,
    selectedOrder,
    totalCount: orders.length,
    fetchOrders,
    refreshOrders,
    setSearchQuery,
    selectOrder,
    exportOrders,
    exportOrder,
    exportPdf,
  };
};
