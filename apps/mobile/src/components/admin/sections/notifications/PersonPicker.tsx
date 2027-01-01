// apps/mobile/src/components/admin/sections/notifications/PersonPicker.tsx
//
// A person filter: the chosen person with a way to clear it, or a search field that lists
// matching accounts from the phone's synced copy (usePersonSearch).

import React from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { User, X } from 'lucide-react-native';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { spacing } from '../../../../utils/theme';
import { usePersonSearch, type PersonChoice } from '../../../../viewModels/admin/usePersonSearch';
import { Button } from '../../../ui/Button';
import { partStyles } from './NotificationParts';

export function PersonPicker({
  label,
  person,
  onChoose,
}: {
  label: string;
  person: PersonChoice | null;
  onChoose: (person: PersonChoice | null) => void;
}) {
  const colors = useThemeColors();
  const people = usePersonSearch();

  if (person) {
    return (
      <View>
        <Text style={[partStyles.label, { color: colors.textSecondary }]}>{label}</Text>
        <View style={[partStyles.item, partStyles.row, { borderColor: colors.border }]}>
          <User size={16} color={colors.textSecondary} />
          <View style={styles.grow}>
            <Text style={[partStyles.body, { color: colors.text }]}>{person.name}</Text>
            {person.email && person.email !== person.name ? (
              <Text style={[partStyles.small, { color: colors.textSecondary }]}>{person.email}</Text>
            ) : null}
          </View>
          <Button
            variant="ghost"
            size="icon-sm"
            icon={X}
            accessibilityLabel={`Clear ${label.toLowerCase()}`}
            onPress={() => onChoose(null)}
          />
        </View>
      </View>
    );
  }

  return (
    <View>
      <Text style={[partStyles.label, { color: colors.textSecondary }]}>{label}</Text>
      <TextInput
        style={[partStyles.input, { backgroundColor: colors.background, color: colors.text, borderColor: colors.border }]}
        value={people.search}
        onChangeText={people.setSearch}
        placeholder="Name or email"
        placeholderTextColor={colors.placeholder}
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel={`${label}: search by name or email`}
      />
      {people.search.trim().length >= 2 && people.matches.length === 0 ? (
        <Text style={[partStyles.small, styles.hint, { color: colors.textSecondary }]}>
          Nobody on this phone matches. Accounts sync to admins' phones.
        </Text>
      ) : null}
      {people.matches.map(p => (
        <TouchableOpacity
          key={p.id}
          style={[styles.match, { borderColor: colors.border }]}
          onPress={() => {
            people.setSearch('');
            onChoose(p);
          }}
          accessibilityRole="button"
          accessibilityLabel={`Choose ${p.name}`}
        >
          <Text style={[partStyles.body, { color: colors.text }]}>{p.name}</Text>
          {p.email && p.email !== p.name ? (
            <Text style={[partStyles.small, { color: colors.textSecondary }]}>{p.email}</Text>
          ) : null}
        </TouchableOpacity>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  hint: { marginTop: spacing.xs },
  match: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: spacing.sm,
    minHeight: 44,
    justifyContent: 'center',
  },
});
