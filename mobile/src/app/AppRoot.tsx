import React, { useMemo } from 'react';
import { StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { engine, EngineContractMismatch } from '../core/engine';
import { en } from '../i18n/en';

/** Phase 1 shell: proves the native Go engine loads with the right contract. */
function AppRoot(): React.JSX.Element {
  const engineOk = useMemo(() => {
    try {
      engine.checkContract();
      return true;
    } catch (e) {
      if (e instanceof EngineContractMismatch) {
        return false;
      }
      throw e;
    }
  }, []);

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      <SafeAreaView style={styles.container}>
        <View>
          <Text style={styles.title}>{en.appName}</Text>
          <Text>{engineOk ? en.engineReady : en.engineFailed}</Text>
          <Text style={styles.note}>{en.migrationNote}</Text>
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 28, fontWeight: '600', marginBottom: 8 },
  note: { marginTop: 16, opacity: 0.6 },
});

export default AppRoot;
