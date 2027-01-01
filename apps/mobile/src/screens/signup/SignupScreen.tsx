import React, { useState, useRef, useCallback } from 'react';
import { turnsWithDirection } from '../../i18n/neverMirrors';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Platform,
  Alert,
} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  Easing,
  runOnJS,
} from 'react-native-reanimated';
import { ChevronLeft } from 'lucide-react-native';
import { AnimatedGradientBackground } from '../../components/ui/AnimatedGradientBackground';
import { SignupProvider, useSignupContext } from './SignupContext';
import { StepProgressBar } from './components/StepProgressBar';
import { StepNavigationBar } from './components/StepNavigationBar';
import { TermsDrawer } from './components/TermsDrawer';
import { UserTypeStep } from './steps/UserTypeStep';
import { CredentialsStep } from './steps/CredentialsStep';
import { TwoFactorSetupStep } from './steps/TwoFactorSetupStep';
import { ProfileStep } from './steps/ProfileStep';
import { LicenseUploadStep } from './steps/LicenseUploadStep';
import { MissionSelectStep } from './steps/MissionSelectStep';
import { authService } from '../../services/AuthService';
import { useAuth } from '../../contexts/AuthContext';
import { usePasskey } from '../../hooks/usePasskey';
import { useOptionalToast } from '../../hooks/useToast';
import { OrgLogo } from '../../components/org/OrgLogo';
import { signInGround as ground } from '../../theme/signInGround';
import { FormLayout } from '../../components/form/FormLayout';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStaffDocuments } from '../../hooks/useStaffDocuments';
import { loadStaffDocuments, rememberAgreed } from '../../services/OrgLegalService';
import { buildSignupAgreements, toAgreementPlatform } from '../../utils/staffAgreements';
import { licenseUploadFailureAlert } from '../../utils/signupLicenses';
import { isClinician } from '@firstline/shared/user';
import { errorForLog } from '../../utils/logSafe';

interface SignupScreenProps {
  onSignupComplete: (user: any) => void;
  onBackToLogin: () => void;
}

const SignupScreenInner: React.FC<SignupScreenProps> = ({
  onSignupComplete,
  onBackToLogin,
}) => {
  const {
    currentStep,
    formData,
    isSubmitting,
    setSubmitting,
    setEmailExists,
    goNext,
    goBack,
  } = useSignupContext();

  const { login } = useAuth();
  const [termsOpen, setTermsOpen] = useState(false);
  // The server's published terms and privacy policy (or the bundled text): shown in the
  // drawer, and their version ids go with the signup request.
  const staffDocuments = useStaffDocuments();
  const { register: registerPasskey, isSupported: passkeySupported } = usePasskey();
  const scrollRef = useRef<ScrollView>(null);
  const insets = useSafeAreaInsets();
  const pendingUserRef = useRef<any>(null);

  // Exit animation (signup success only — nav transitions handled by App.tsx)
  const exitOpacity = useSharedValue(1);
  const exitTranslateY = useSharedValue(0);

  // ToastProvider may not be mounted yet during signup
  const toastFunction = useOptionalToast()?.toast;

  const finishSignup = useCallback(() => {
    if (pendingUserRef.current) {
      onSignupComplete(pendingUserRef.current);
      pendingUserRef.current = null;
    }
  }, [onSignupComplete]);

  const playExitAnimation = useCallback(
    (user: any) => {
      pendingUserRef.current = user;
      exitOpacity.value = withTiming(0, {
        duration: 400,
        easing: Easing.out(Easing.ease),
      });
      exitTranslateY.value = withTiming(
        -60,
        {
          duration: 400,
          easing: Easing.out(Easing.ease),
        },
        () => {
          runOnJS(finishSignup)();
        },
      );
    },
    [exitOpacity, exitTranslateY, finishSignup],
  );

  const exitAnimatedStyle = useAnimatedStyle(() => ({
    opacity: exitOpacity.value,
    transform: [{ translateY: exitTranslateY.value }],
  }));

  // Handle "Next" with email check on step 1
  const handleNext = async () => {
    if (currentStep === 1) {
      // Check email availability before proceeding
      const result = await authService.checkEmailExists(formData.email);
      if (result.exists) {
        setEmailExists(true);
        if (toastFunction) {
          toastFunction({
            title: 'Account already exists. Please sign in instead.',
            variant: 'destructive',
          });
        }
        return;
      }
      setEmailExists(false);
    }
    goNext();
    // Scroll to top on step change
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  };

  const handleBack = () => {
    goBack();
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  };

  // Submit handler
  const handleSubmit = async () => {
    if (isSubmitting) return;
    setSubmitting(true);

    try {
      // 1. Create account
      console.log('[Signup] Creating account...');
      // Normally loaded long before; if not, the same request is shared.
      const agreements = buildSignupAgreements(
        staffDocuments ?? (await loadStaffDocuments()),
        toAgreementPlatform(Platform.OS),
      );
      const signupResult = await authService.signup({
        email: formData.email,
        password: formData.password,
        accountType: formData.accountType!,
        totpCredentialData: formData.totpCredentialData || undefined,
        firstName: formData.firstName,
        lastName: formData.lastName,
        dob: formData.dob,
        doctorSpecialty: formData.doctorSpecialty,
        languages: formData.languages,
        countries: formData.countries,
        gender: formData.gender || undefined,
        missionIds: formData.missionIds,
        agreements,
      });

      if (!signupResult.success || !signupResult.userId) {
        Alert.alert('Signup Failed', signupResult.error || 'An error occurred');
        setSubmitting(false);
        return;
      }

      console.log('[Signup] Account created:', signupResult.userId);
      rememberAgreed([agreements.staff_terms, agreements.staff_privacy]);

      // 2. Upload medical licenses (Doctor only)
      if (
        isClinician(formData.accountType) &&
        formData.medicalLicenses.length > 0
      ) {
        console.log('[Signup] Uploading medical licenses...');
        const failedLicenses: string[] = [];
        for (const license of formData.medicalLicenses) {
          let uploaded = false;
          try {
            uploaded = await authService.uploadLicense(
              { uri: license.uri, name: license.name, type: license.type },
              formData.firstName,
              formData.lastName,
              license.specialty,
              signupResult.userId,
            );
          } catch (uploadErr) {
            console.error('[Signup] License upload failed for', license.specialty, errorForLog(uploadErr));
          }
          // Carry on with the others; say which ones didn't arrive before going on.
          if (!uploaded) failedLicenses.push(license.specialty);
        }
        const licenseAlert = licenseUploadFailureAlert(failedLicenses);
        if (licenseAlert) {
          await new Promise<void>(resolve =>
            Alert.alert(licenseAlert[0], licenseAlert[1], [{ text: 'OK', onPress: () => resolve() }], {
              cancelable: false,
            }),
          );
        }
      }

      // 3. Register passkey (if enabled)
      if (formData.passkeyEnabled && passkeySupported) {
        try {
          console.log('[Signup] Registering passkey...');
          await registerPasskey(formData.email, {
            userId: signupResult.userId,
            registrationToken: signupResult.passkeyRegistrationToken,
          });
          console.log('[Signup] Passkey registered successfully');
        } catch (passkeyErr) {
          console.warn('[Signup] Passkey registration failed (non-blocking):', errorForLog(passkeyErr));
          // Continue - user can add passkey later from profile
        }
      }

      // 4. Auto-login to get tokens
      console.log('[Signup] Auto-logging in...');
      const loginResult = await authService.login({
        email: formData.email,
        password: formData.password,
      });

      if (loginResult.success && loginResult.user) {
        console.log('[Signup] Auto-login successful, transitioning...');
        // AuthContext owns the signed-in user, pending accounts included.
        await login(loginResult.user);
        playExitAnimation(loginResult.user);
      } else {
        // If auto-login fails, still tell user account was created
        Alert.alert(
          'Account Created',
          'Your account was created successfully! Please sign in.',
          [{ text: 'OK', onPress: onBackToLogin }],
        );
        setSubmitting(false);
      }
    } catch (error) {
      console.error('[Signup] Submit error:', errorForLog(error));
      Alert.alert(
        'Error',
        error instanceof Error ? error.message : 'An error occurred during signup',
      );
      setSubmitting(false);
    }
  };

  const renderStep = () => {
    switch (currentStep) {
      case 0:
        return <UserTypeStep />;
      case 1:
        return <CredentialsStep onOpenTerms={() => setTermsOpen(true)} />;
      case 2:
        return <TwoFactorSetupStep />;
      case 3:
        return <ProfileStep />;
      case 4:
        return isClinician(formData.accountType)
          ? <LicenseUploadStep />
          : <MissionSelectStep />;
      case 5:
        return <MissionSelectStep />;
      default:
        return null;
    }
  };

  return (
    <Animated.View style={[styles.container, exitAnimatedStyle]}>
      <AnimatedGradientBackground />

      {/* The shared form layout (UI-9): Next / Back stay above the keyboard and clear of the
          home indicator / navigation bar; the header clears the status bar. */}
      <View style={styles.overlay}>
        <FormLayout
          scrollRef={scrollRef}
          contentContainerStyle={styles.scrollContentContainer}
          scrollProps={{ showsVerticalScrollIndicator: false }}
          // Before sign-in there is no tab bar: only the safe area is below.
          bottomInset={insets.bottom}
          background="transparent"
          footerStyle={styles.footer}
          header={
            <>
              <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
                <TouchableOpacity
                  style={styles.backToLogin}
                  onPress={onBackToLogin}
                  activeOpacity={0.7}
                  hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
                  accessibilityRole="button"
                >
                  <ChevronLeft size={20} color="rgba(255,255,255,0.6)" style={turnsWithDirection()} />
                  <Text style={styles.backToLoginText}>Sign In</Text>
                </TouchableOpacity>
                <View style={styles.logoRow}>
                  {/* The ground is dark in both appearances: the Firstline mark is drawn light (not by the phone's scheme). */}
                  <OrgLogo style={styles.logoImage} color={ground.text} />
                </View>
                <View style={{ width: 70 }} />
              </View>

              <Text style={styles.screenTitle}>Create Account</Text>

              <StepProgressBar />
            </>
          }
          footer={
            <StepNavigationBar
              onSubmit={handleSubmit}
              onNext={handleNext}
              onBack={handleBack}
            />
          }
        >
          {renderStep()}
        </FormLayout>
      </View>

      {/* Terms Drawer */}
      <TermsDrawer
        isOpen={termsOpen}
        onClose={() => setTermsOpen(false)}
        documents={staffDocuments}
      />
    </Animated.View>
  );
};

export default function SignupScreen(props: SignupScreenProps) {
  return (
    <SignupProvider>
      <SignupScreenInner {...props} />
    </SignupProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  backToLogin: {
    flexDirection: 'row',
    alignItems: 'center',
    width: 70,
  },
  backToLoginText: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.6)',
    marginLeft: 2,
  },
  logoRow: {
    alignItems: 'center',
  },
  logoImage: {
    width: 40,
    height: 40,
    borderRadius: 10,
  },
  screenTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.7)',
    textAlign: 'center',
    marginBottom: 4,
  },
  // StepNavigationBar draws its own line and padding.
  footer: {
    borderTopWidth: 0,
    paddingHorizontal: 0,
    paddingTop: 0,
    paddingBottom: 0,
  },
  scrollContentContainer: {
    paddingBottom: 20,
  },
});
