import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useSignupContext } from '../SignupContext';
import { signInGround as ground } from '../../../theme/signInGround';

// Sign-up progress in near-white on the dark ground for every account type (design-system
// Phase 7; it was blue for clinicians and teal otherwise).
export const StepProgressBar: React.FC = () => {
  const { progress } = useSignupContext();

  return (
    <View style={styles.container}>
      <View style={styles.track}>
        <View
          style={[
            styles.fill,
            {
              width: `${Math.min(progress, 100)}%`,
              backgroundColor: ground.fill,
            },
          ]}
        />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 24,
    paddingTop: 4,
    paddingBottom: 8,
  },
  track: {
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.1)',
    overflow: 'hidden',
  },
  fill: {
    height: 4,
    borderRadius: 2,
  },
});
