import 'package:flutter/foundation.dart';

import '../../../core/repositories/auth_service.dart';

/// Connects Auth screens directly to Firebase Auth (`gvya-studio-prod`).
class AuthController extends ChangeNotifier {
  AuthController({required AuthGateway authGateway}) : _auth = authGateway;

  final AuthGateway _auth;

  bool _isSubmitting = false;
  String? _errorMessage;
  bool _resetSent = false;

  bool get isSubmitting => _isSubmitting;
  String? get errorMessage => _errorMessage;
  bool get resetSent => _resetSent;

  Future<bool> signIn({
    required String email,
    required String password,
  }) async {
    _isSubmitting = true;
    _errorMessage = null;
    notifyListeners();
    try {
      await _auth.signInWithEmailAndPassword(email: email, password: password);
      return true;
    } catch (error) {
      _errorMessage = FirebaseAuthGateway.friendlyErrorMessage(error);
      return false;
    } finally {
      _isSubmitting = false;
      notifyListeners();
    }
  }

  Future<bool> register({
    required String fullName,
    required String email,
    required String password,
  }) async {
    _isSubmitting = true;
    _errorMessage = null;
    notifyListeners();
    try {
      await _auth.registerWithEmailAndPassword(
        fullName: fullName,
        email: email,
        password: password,
      );
      return true;
    } catch (error) {
      _errorMessage = FirebaseAuthGateway.friendlyErrorMessage(error);
      return false;
    } finally {
      _isSubmitting = false;
      notifyListeners();
    }
  }

  Future<bool> sendPasswordReset(String email) async {
    _isSubmitting = true;
    _resetSent = false;
    _errorMessage = null;
    notifyListeners();
    try {
      await _auth.sendPasswordResetEmail(email);
      _resetSent = true;
      return true;
    } catch (error) {
      _errorMessage = FirebaseAuthGateway.friendlyErrorMessage(error);
      return false;
    } finally {
      _isSubmitting = false;
      notifyListeners();
    }
  }

  void clearStatus() {
    _errorMessage = null;
    _resetSent = false;
    notifyListeners();
  }
}
