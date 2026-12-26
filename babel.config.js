module.exports = function (api) {
  api.cache(true);
  return {
    // babel-preset-expo auto-injects react-native-worklets/plugin (Reanimated
    // 4's worklet compiler) because react-native-worklets is installed.
    // babel-preset-expo@58 defaults Hermes to hermes-v1 (no private property transforms) and probes
    // @expo/ui/babel-plugin (missing in @expo/ui@0.2.x). Pin hermes-v0 & expoUi: false for SDK 54 Hermes.
    presets: [
      [
        "babel-preset-expo",
        {
          jsxImportSource: "nativewind",
          expoUi: false,
          unstable_transformProfile: "hermes-v0",
        },
      ],
      "nativewind/babel",
    ],
  };
};
