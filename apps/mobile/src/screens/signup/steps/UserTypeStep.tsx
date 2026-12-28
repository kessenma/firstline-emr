import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { FileText } from 'lucide-react-native';
import { getRoleColor } from '@firstline/shared/theme';
import { useSignupContext } from '../SignupContext';
import { palette } from '../../../utils/colors';
import { RoleIcon } from '../../../components/ui/RoleIcon';
import { accountTypeWord } from '@firstline/shared/patient';
import { CLINICIAN, TRIAGE, isClinician, type StoredAccountType } from '@firstline/shared/user';
import { typeStyles } from '../../../theme/typography';
import { signInGround as ground } from '../../../theme/signInGround';

type SignupRole = StoredAccountType;

// `accountType` is the stored value, which sign-up sends; the card shows its word.
const ROLE_OPTIONS: { accountType: SignupRole; description: string }[] = [
  { accountType: CLINICIAN, description: 'Consulting physician or surgeon' },
  { accountType: TRIAGE, description: 'Patient triage and coordination' },
];

export const UserTypeStep: React.FC = () => {
  const { formData, updateFormData } = useSignupContext();

  const handleSelect = (type: SignupRole) => {
    updateFormData({ accountType: type });
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Choose Your Role</Text>
      <Text style={styles.subtitle}>Select the type of account you'd like to create</Text>

      <View style={styles.cardsRow}>
        {ROLE_OPTIONS.map(({ accountType: type, description }) => {
          const isSelected = formData.accountType === type;
          const roleColor = getRoleColor(type);

          return (
            <TouchableOpacity
              key={type}
              style={[
                styles.card,
                isSelected && {
                  borderColor: roleColor,
                  backgroundColor: roleColor + '26', // 15% opacity
                },
              ]}
              onPress={() => handleSelect(type)}
              activeOpacity={0.7}
            >
              <View
                style={[
                  styles.iconCircle,
                  {
                    backgroundColor: isSelected
                      ? roleColor
                      : 'rgba(255,255,255,0.1)',
                  },
                ]}
              >
                <RoleIcon
                  accountType={type}
                  size={28}
                  color={isSelected ? ground.text : 'rgba(255,255,255,0.6)'}
                />
              </View>
              <Text
                style={[styles.cardTitle, isSelected && { color: roleColor }]}
              >
                {accountTypeWord(type)}
              </Text>
              <Text style={styles.cardDescription}>{description}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {isClinician(formData.accountType) && (
        <Animated.View
          entering={FadeIn.duration(400)}
          exiting={FadeOut.duration(200)}
          style={styles.licenseBanner}
        >
          <FileText size={18} color={palette.blue[400]} style={{ marginRight: 10 }} />
          <Text style={styles.licenseBannerText}>
            Please have your medical license ready — you'll need to upload it during signup.
          </Text>
        </Animated.View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  title: {
    ...typeStyles.pageTitle,
    color: ground.text,
    marginBottom: 8,
    textAlign: 'center',
  },
  subtitle: {
    ...typeStyles.body,
    color: 'rgba(255,255,255,0.6)',
    marginBottom: 32,
    textAlign: 'center',
  },
  cardsRow: {
    flexDirection: 'row',
    gap: 16,
    width: '100%',
  },
  card: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 28,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.15)',
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  cardTitle: {
    ...typeStyles.cardTitle,
    color: 'rgba(255,255,255,0.85)',
    marginBottom: 4,
  },
  cardDescription: {
    ...typeStyles.caption,
    color: 'rgba(255,255,255,0.5)',
    textAlign: 'center',
  },
  licenseBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 24,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: 'rgba(79,142,201,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(79,142,201,0.25)',
  },
  licenseBannerText: {
    ...typeStyles.body,
    flex: 1,
    color: 'rgba(255,255,255,0.75)',
  },
});
