import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  TextInput,
} from 'react-native';
import { FileText, X, Download } from 'lucide-react-native';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import {
  useMedOrdersViewModel,
  type AdminMedOrder,
} from '../../../../viewModels/admin/useMedOrdersViewModel';
import { EmptyState, ErrorState, LoadingState } from '../../shared';
import { OrderDetailsModal } from './OrderDetailsModal';
import { Button } from '../../../ui/Button';
import { UNKNOWN_PATIENT, formatOrderDate } from '../../../../utils/admin/medOrders';
import { useOrgProfile } from '../../../../hooks/useOrgProfile';
import { blocksScreenshots } from '../../../../utils/orgProfile';
import { pdfShowsInitials } from '../../../../utils/patientNameScreens';

export const MedOrdersView: React.FC = () => {
  const colors = useThemeColors();
  const viewModel = useMedOrdersViewModel();

  const {
    filteredOrders,
    isLoading,
    isRefreshing,
    isExporting,
    error,
    searchQuery,
    selectedOrder,
    totalCount,
    refreshOrders,
    setSearchQuery,
    selectOrder,
    exportOrders,
    exportPdf,
  } = viewModel;
  // Patient names on the PDF follow the screen protection (D11): initials while the
  // organisation keeps patient names out of screenshots.
  const { profile } = useOrgProfile();
  const namesAsInitials = pdfShowsInitials(blocksScreenshots(profile));

  const renderSearchBar = () => (
    <View style={[styles.searchContainer, { backgroundColor: colors.surface }]}>
      <TextInput
        style={[styles.searchInput, { color: colors.text }]}
        placeholder="Search by patient, clinician, medication..."
        placeholderTextColor={colors.textSecondary}
        value={searchQuery}
        onChangeText={setSearchQuery}
      />
      {searchQuery ? (
        <TouchableOpacity
          onPress={() => setSearchQuery('')}
          style={styles.clearButton}
          accessibilityLabel="Clear search"
        >
          <X size={20} color={colors.textSecondary} />
        </TouchableOpacity>
      ) : null}
    </View>
  );

  const renderActionBar = () => (
    <View style={styles.actionBar}>
      <Text style={[styles.countText, { color: colors.textSecondary }]}>
        {searchQuery.trim()
          ? `${filteredOrders.length} of ${totalCount} orders`
          : `${totalCount} orders`}
      </Text>
      <View style={styles.exportButtons}>
        <Button
          size="sm"
          leftIcon={Download}
          onPress={exportOrders}
          disabled={isExporting || filteredOrders.length === 0}
        >
          Export CSV
        </Button>
        <Button
          size="sm"
          variant="outline"
          leftIcon={FileText}
          onPress={() => exportPdf(namesAsInitials)}
          disabled={isExporting || filteredOrders.length === 0}
          accessibilityLabel="Export PDF"
        >
          PDF
        </Button>
      </View>
    </View>
  );

  const renderOrderCard = (order: AdminMedOrder) => {
    const medicationNames = order.medications.map((m) => m.medication).filter(Boolean);
    return (
      <TouchableOpacity
        key={order.id}
        style={[styles.orderCard, { backgroundColor: colors.surface }]}
        onPress={() => selectOrder(order)}
      >
        <View style={styles.orderCardHeader}>
          <FileText size={20} color={colors.primary} />
          <Text style={[styles.orderTitle, { color: colors.text }]}>
            {order.patientName || UNKNOWN_PATIENT}
          </Text>
        </View>

        <View style={styles.orderCardSection}>
          <Text style={[styles.orderCardLabel, { color: colors.textSecondary }]}>
            Prescribed by
          </Text>
          <Text style={[styles.orderCardValue, { color: colors.text }]}>
            {order.prescribingDr || 'Not recorded'}
          </Text>
        </View>

        <View style={styles.orderCardSection}>
          <Text style={[styles.orderCardLabel, { color: colors.textSecondary }]}>
            Medications ({order.medications.length})
          </Text>
          <Text style={[styles.orderCardValue, { color: colors.text }]}>
            {medicationNames.length > 0 ? medicationNames.join(', ') : 'None listed'}
          </Text>
        </View>

        <View style={[styles.orderCardFooter, { borderTopColor: colors.border }]}>
          <Text style={[styles.orderCardDate, { color: colors.textSecondary }]}>
            {formatOrderDate(order.orderDate)}
          </Text>
        </View>
      </TouchableOpacity>
    );
  };

  if (isLoading && !isRefreshing) {
    return <LoadingState message="Loading medical orders..." />;
  }

  if (error) {
    return (
      <ErrorState
        title="Failed to Load Orders"
        message={error}
        onRetry={() => viewModel.fetchOrders()}
      />
    );
  }

  return (
    <View style={styles.container}>
      {renderSearchBar()}
      {renderActionBar()}

      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        style={styles.scrollView}
        contentContainerStyle={styles.scrollViewContent}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={refreshOrders}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        {filteredOrders.length === 0 ? (
          <EmptyState
            icon={FileText}
            title="No Orders Found"
            message={searchQuery ? 'Try another search' : 'No medical orders to display'}
            action={searchQuery ? { label: 'Clear Search', onPress: () => setSearchQuery('') } : undefined}
          />
        ) : (
          filteredOrders.map(renderOrderCard)
        )}
      </ScrollView>

      {selectedOrder && (
        <OrderDetailsModal
          order={selectedOrder}
          visible={!!selectedOrder}
          onClose={() => selectOrder(null)}
          onExport={viewModel.exportOrder}
          isExporting={isExporting}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginVertical: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
    paddingVertical: 4,
  },
  clearButton: {
    padding: 4,
  },
  actionBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 8,
  },
  countText: {
    fontSize: 14,
    flexShrink: 1,
  },
  exportButtons: {
    flexDirection: 'row',
    gap: 8,
  },
  scrollView: {
    flex: 1,
  },
  scrollViewContent: {
    padding: 16,
    gap: 12,
  },
  orderCard: {
    borderRadius: 12,
    padding: 16,
    gap: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  orderCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  orderTitle: {
    fontSize: 16,
    fontWeight: '700',
    flex: 1,
  },
  orderCardSection: {
    gap: 4,
  },
  orderCardLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  orderCardValue: {
    fontSize: 14,
  },
  orderCardFooter: {
    paddingTop: 8,
    borderTopWidth: 1,
  },
  orderCardDate: {
    fontSize: 12,
  },
});
