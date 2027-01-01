import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';

/// Real Firebase Authentication adapter targeting `gvya-studio-prod`.
/// Never stores passwords or exposes backend credentials.
abstract class AuthGateway {
  Stream<bool> get authStateChanges;
  bool get isSignedIn;
  String? get currentEmail;
  Future<String?> getIdToken({bool forceRefresh = false});
  Future<void> signInWithEmailAndPassword({
    required String email,
    required String password,
  });
  Future<void> registerWithEmailAndPassword({
    required String fullName,
    required String email,
    required String password,
  });
  Future<void> sendPasswordResetEmail(String email);
  Future<void> signOut();
}

class FirebaseAuthGateway implements AuthGateway {
  FirebaseAuthGateway({FirebaseAuth? firebaseAuth})
      : _auth = firebaseAuth ?? FirebaseAuth.instance;

  final FirebaseAuth _auth;

  @override
  Stream<bool> get authStateChanges =>
      _auth.authStateChanges().map((user) => user != null);

  @override
  bool get isSignedIn => _auth.currentUser != null;

  @override
  String? get currentEmail => _auth.currentUser?.email;

  @override
  Future<String?> getIdToken({bool forceRefresh = false}) async {
    final user = _auth.currentUser;
    if (user == null) return null;
    try {
      return await user.getIdToken(forceRefresh);
    } catch (e) {
      debugPrint('Failed to fetch Firebase ID token: $e');
      return null;
    }
  }

  @override
  Future<void> signInWithEmailAndPassword({
    required String email,
    required String password,
  }) async {
    await _auth.signInWithEmailAndPassword(
      email: email.trim(),
      password: password,
    );
  }

  @override
  Future<void> registerWithEmailAndPassword({
    required String fullName,
    required String email,
    required String password,
  }) async {
    final credential = await _auth.createUserWithEmailAndPassword(
      email: email.trim(),
      password: password,
    );
    await credential.user?.updateDisplayName(fullName.trim());
    await credential.user?.reload();
  }

  @override
  Future<void> sendPasswordResetEmail(String email) async {
    await _auth.sendPasswordResetEmail(email: email.trim());
  }

  @override
  Future<void> signOut() async {
    await _auth.signOut();
  }

  static String friendlyErrorMessage(Object error) {
    if (error is FirebaseAuthException) {
      return switch (error.code) {
        'invalid-email' => 'Please enter a valid email address.',
        'user-disabled' => 'This account has been disabled.',
        'user-not-found' || 'wrong-password' || 'invalid-credential' =>
          'Incorrect email or password.',
        'email-already-in-use' => 'An account already exists with this email.',
        'weak-password' => 'Choose a stronger password (at least 6 characters).',
        'too-many-requests' => 'Too many attempts. Please wait and try again.',
        'network-request-failed' =>
          'Network error. Check your internet connection.',
        'operation-not-allowed' =>
          'Email/password sign-in is not enabled in Firebase Console for gvya-studio-prod.',
        _ => error.message ?? 'Authentication failed. Please try again.',
      };
    }
    return 'Authentication failed. Please try again.';
  }
}
