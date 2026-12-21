import React from 'react';
import { createStackNavigator } from '@react-navigation/stack';
import HomeScreen from '../screens/HomeScreen';
import CreatePatientScreen from '../screens/CreatePatientScreen';

export type HomeStackParamList = {
  HomeMain: undefined;
  CreatePatient: undefined;
};

const Stack = createStackNavigator<HomeStackParamList>();

export function HomeStackNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="HomeMain" component={HomeScreen} />
      <Stack.Screen
        name="CreatePatient"
        component={CreatePatientScreen}
        options={{ presentation: 'card' }}
      />
    </Stack.Navigator>
  );
}
