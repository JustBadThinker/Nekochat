const { withGradleProperties } = require('expo/config-plugins');

const PROPERTY_KEY = 'AsyncStorage_db_size_in_MB';

/**
 * Raises Android's @react-native-async-storage/async-storage SQLite database cap
 * (default 6 MB) in gradle.properties so large user libraries don't hit SQLITE_FULL.
 */
module.exports = function withAndroidAsyncStorageSize(config, sizeInMB = 100) {
  return withGradleProperties(config, modConfig => {
    const filtered = modConfig.modResults.filter(
      item => !(item.type === 'property' && item.key === PROPERTY_KEY)
    );
    filtered.push({
      type: 'property',
      key: PROPERTY_KEY,
      value: String(sizeInMB),
    });
    modConfig.modResults = filtered;
    return modConfig;
  });
};
