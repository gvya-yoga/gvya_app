// Generated from Firebase project gvya-studio-prod SDK configuration.
// Android native init also reads gitignored android/app/google-services.json.
import 'package:firebase_core/firebase_core.dart' show FirebaseOptions;
import 'package:flutter/foundation.dart'
    show defaultTargetPlatform, kIsWeb, TargetPlatform;

class DefaultFirebaseOptions {
  static FirebaseOptions get currentPlatform {
    if (kIsWeb) {
      return web;
    }
    switch (defaultTargetPlatform) {
      case TargetPlatform.android:
        return android;
      default:
        throw UnsupportedError(
          'DefaultFirebaseOptions are configured for Android and Web on gvya-studio-prod.',
        );
    }
  }

  static const FirebaseOptions web = FirebaseOptions(
    apiKey: 'AIzaSyA12nnQrheY_w63k3k59xqViS3lggiZ2iU',
    appId: '1:1002144388175:web:668921baa829367af4463a',
    messagingSenderId: '1002144388175',
    projectId: 'gvya-studio-prod',
    authDomain: 'gvya-studio-prod.firebaseapp.com',
    storageBucket: 'gvya-studio-prod.firebasestorage.app',
  );

  static const FirebaseOptions android = FirebaseOptions(
    apiKey: 'AIzaSyCkK91Upwzt8CVx5YGV5S953F-UUkmnoIs',
    appId: '1:1002144388175:android:b6b2e37f802f5d92f4463a',
    messagingSenderId: '1002144388175',
    projectId: 'gvya-studio-prod',
    storageBucket: 'gvya-studio-prod.firebasestorage.app',
  );
}