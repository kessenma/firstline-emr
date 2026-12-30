import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  ScrollView,
  TouchableOpacity,
  Dimensions,
} from 'react-native';
import { X, Download, Calendar, User, Pill } from 'lucide-react-native';
import { useTheme } from '../../../../contexts/ThemeContext';
import type { AdminMedOrder } from '../../../../viewModels/admin/useMedOrdersViewModel';
import { Button } from '../../../ui/Button';
import { UNKNOWN_PATIENT, formatOrderDate } from '../../../../utils/admin/medOrders';

interface OrderDetailsModalProps {
  order: AdminMedOrder;
  visible: boolean;
  onClose: () => void;
  onExport: (orderId: string) => Promise<void>;
  isExporting?: boolean;
}

const { height: SCREEN_HEIGHT } = Dimensions.get('window');

export const OrderDetailsModal: React.FC<OrderDetailsModalProps> = ({
  order,
  visible,
  onClose,
  onExport,
  isExporting = false,
}) => {
  const { theme, themeMode } = useTheme();
  const isDark = themeMode === 'dark';
  const cardBackground = isDark ? theme.colors.background : theme.colors.surface;

  const row = (label: string, value: string) => (
    <View style={styles.infoRow}>
      <Text style={[styles.infoLabel, { color: theme.colors.textSecondary }]}>{label}</Text>
      <Text style={[styles.infoValue, { color: theme.colors.text }]}>{value}</Text>
    </View>
  );

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View
          style={[
            styles.modalContent,
            { backgroundColor: isDark ? theme.colors.surface : theme.colors.background },
          ]}
        >
          <View style={[styles.modalHeader, { borderBottomColor: theme.colors.border }]}>
            <Text style={[styles.modalTitle, { color: theme.colors.text }]}>Order Details</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeButton} accessibilityLabel="Close">
              <X size={24} color={theme.colors.text} />
            </TouchableOpacity>
          </View>

          <ScrollView
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            style={styles.modalScroll}
            contentContainerStyle={styles.modalScrollContent}
          >
            <View style={[styles.infoCard, { backgroundColor: cardBackground }]}>
              <View style={styles.infoCardHeader}>
                <User size={20} color={theme.colors.primary} />
                <Text style={[styles.infoCardTitle, { color: theme.colors.text }]}>Patient</Text>
              </View>
              {row('Name:', order.patientName || UNKNOWN_PATIENT)}
            </View>

            <View style={[styles.infoCard, { backgroundColor: cardBackground }]}>
              <View style={styles.infoCardHeader}>
                <Calendar size={20} color={theme.colors.primary} />
                <Text style={[styles.infoCardTitle, { color: theme.colors.text }]}>Order</Text>
              </View>
              {row('Prescribed by:', order.prescribingDr || 'Not recorded')}
              {row('Ordered:', formatOrderDate(order.orderDate))}
              {row('Order ID:', order.id)}
            </View>

            <View style={[styles.infoCard, { backgroundColor: cardBackground }]}>
              <View style={styles.infoCardHeader}>
                <Pill size={20} color={theme.colors.primary} />
                <Text style={[styles.infoCardTitle, { color: theme.colors.text }]}>
                  Medications ({order.medications.length})
                </Text>
              </View>
              {order.medications.length === 0 ? (
                <Text style={[styles.sectionValue, { color: theme.colors.textSecondary }]}>
                  None listed
                </Text>
              ) : (
                order.medications.map((m, i) => (
                  <View
                    key={`${order.id}-${i}`}
                    style={[styles.medication, i > 0 && { borderTopColor: theme.colors.border, borderTopWidth: 1 }]}
                  >
                    <Text style={[styles.medicationName, { color: theme.colors.text }]}>
                      {m.medication || 'Unnamed medication'}
                    </Text>
                    {!!m.dosage && row('Dosage:', m.dosage)}
                    {!!m.frequency && row('Frequency:', m.frequency)}
                    {!!m.quantity && row('Quantity:', m.quantity)}
                    {!!m.diagnosis && row('Diagnosis:', m.diagnosis)}
                  </View>
                ))
              )}
            </View>
          </ScrollView>

          <View style={[styles.modalFooter, { borderTopColor: theme.colors.border }]}>
            <Button
              size="lg"
              leftIcon={Download}
              onPress={() => onExport(order.id)}
              disabled={isExporting}
            >
              Export CSV
            </Button>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    height: SCREEN_HEIGHT * 0.9,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 5,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '700',
  },
  closeButton: {
    padding: 4,
  },
  modalScroll: {
    flex: 1,
  },
  modalScrollContent: {
    padding: 20,
    gap: 16,
  },
  sectionValue: {
    fontSize: 16,
    lineHeight: 24,
  },
  infoCard: {
    padding: 16,
    borderRadius: 12,
    gap: 12,
  },
  infoCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  infoCardTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  infoLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  infoValue: {
    fontSize: 14,
    flex: 1,
    textAlign: 'right',
  },
  medication: {
    gap: 6,
    paddingTop: 8,
  },
  medicationName: {
    fontSize: 15,
    fontWeight: '600',
  },
  modalFooter: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderTopWidth: 1,
  },
});
