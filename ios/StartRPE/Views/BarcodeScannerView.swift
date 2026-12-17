import AVFoundation
import SwiftUI

struct BarcodeScannerSheet: View {
    @Environment(\.dismiss) private var dismiss
    let onScanned: (String) -> Void

    @State private var torchOn = false
    @State private var manualBarcode = ""
    @State private var cameraError: String?

    var body: some View {
        NavigationStack {
            ZStack {
                AppTheme.bgPage.ignoresSafeArea()

                #if targetEnvironment(simulator)
                VStack(spacing: 14) {
                    Image(systemName: "barcode.viewfinder")
                        .font(.system(size: 52))
                        .foregroundStyle(AppTheme.accentGreen)
                    Text("Cámara no disponible en Simulador")
                        .font(.headline)
                        .foregroundStyle(AppTheme.inkPrimary)
                    Text("Escribe un código de barras (ej. 7501055300075) para probar la búsqueda en Open Food Facts México.")
                        .font(.caption)
                        .foregroundStyle(AppTheme.inkSecondary)
                        .multilineTextAlignment(.center)
                        .padding(.horizontal, 24)
                    manualEntryBar
                }
                #else
                if let cameraError {
                    VStack(spacing: 14) {
                        Image(systemName: "camera.fill")
                            .font(.largeTitle)
                            .foregroundStyle(AppTheme.accentAmber)
                        Text(cameraError)
                            .font(.subheadline)
                            .foregroundStyle(AppTheme.inkPrimary)
                            .multilineTextAlignment(.center)
                            .padding(.horizontal, 24)
                        manualEntryBar
                    }
                } else {
                    BarcodeCameraRepresentable(
                        torchOn: $torchOn,
                        onCodeDetected: { code in
                            onScanned(code)
                            dismiss()
                        },
                        onError: { err in
                            cameraError = err
                        }
                    )
                    .ignoresSafeArea()

                    // Marco de enfoque estilo deportivo
                    VStack {
                        Spacer()
                        RoundedRectangle(cornerRadius: 20, style: .continuous)
                            .stroke(AppTheme.accentGreen, lineWidth: 2.5)
                            .frame(width: 270, height: 150)
                            .overlay(
                                Rectangle()
                                    .fill(AppTheme.accentGreen.opacity(0.65))
                                    .frame(height: 1.5)
                                    .padding(.horizontal, 16)
                            )
                        Text("Apunta al código de barras del empaque")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(.white)
                            .padding(.horizontal, 14)
                            .padding(.vertical, 7)
                            .background(.black.opacity(0.65))
                            .clipShape(Capsule())
                            .padding(.top, 14)
                        Spacer()
                        manualEntryBar
                            .padding(.bottom, 18)
                    }
                }
                #endif
            }
            .navigationTitle("Escanear código")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancelar") { dismiss() }
                }
                #if !targetEnvironment(simulator)
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        torchOn.toggle()
                    } label: {
                        Image(systemName: torchOn ? "flashlight.on.fill" : "flashlight.off.fill")
                            .foregroundStyle(torchOn ? AppTheme.accentGreen : AppTheme.inkPrimary)
                    }
                }
                #endif
            }
        }
    }

    private var manualEntryBar: some View {
        HStack(spacing: 8) {
            TextField("O escribe el código de barras...", text: $manualBarcode)
                .keyboardType(.numberPad)
                .font(.subheadline)
                .foregroundStyle(AppTheme.inkPrimary)
                .padding(10)
                .background(AppTheme.bgCard.opacity(0.92))
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 12).stroke(AppTheme.rule, lineWidth: 1))

            Button("Buscar") {
                let cleaned = manualBarcode.filter(\.isNumber)
                guard cleaned.count >= 6 else { return }
                onScanned(cleaned)
                dismiss()
            }
            .font(.caption.weight(.bold))
            .foregroundStyle(.black)
            .padding(.horizontal, 14)
            .padding(.vertical, 11)
            .background(AppTheme.accentGreen)
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        }
        .padding(.horizontal, 16)
    }
}

#if !targetEnvironment(simulator)
private struct BarcodeCameraRepresentable: UIViewControllerRepresentable {
    @Binding var torchOn: Bool
    let onCodeDetected: (String) -> Void
    let onError: (String) -> Void

    func makeUIViewController(context: Context) -> BarcodeCameraViewController {
        let vc = BarcodeCameraViewController()
        vc.onCodeDetected = onCodeDetected
        vc.onError = onError
        return vc
    }

    func updateUIViewController(_ uiViewController: BarcodeCameraViewController, context: Context) {
        uiViewController.setTorch(on: torchOn)
    }
}

private final class BarcodeCameraViewController: UIViewController, AVCaptureMetadataOutputObjectsDelegate {
    var onCodeDetected: ((String) -> Void)?
    var onError: ((String) -> Void)?

    private let session = AVCaptureSession()
    private var previewLayer: AVCaptureVideoPreviewLayer?
    private var didScan = false

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        checkPermissionsAndStart()
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        previewLayer?.frame = view.bounds
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        stopSession()
    }

    func setTorch(on: Bool) {
        guard let device = AVCaptureDevice.default(for: .video), device.hasTorch else { return }
        try? device.lockForConfiguration()
        device.torchMode = on ? .on : .off
        device.unlockForConfiguration()
    }

    private func checkPermissionsAndStart() {
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized:
            configureSession()
        case .notDetermined:
            AVCaptureDevice.requestAccess(for: .video) { [weak self] granted in
                DispatchQueue.main.async {
                    if granted {
                        self?.configureSession()
                    } else {
                        self?.onError?("Activa el permiso de Cámara en Ajustes para escanear códigos de barras.")
                    }
                }
            }
        default:
            onError?("Permiso de Cámara denegado. Actívalo en Ajustes → START RPE o escribe el código abajo.")
        }
    }

    private func configureSession() {
        guard let device = AVCaptureDevice.default(for: .video),
              let input = try? AVCaptureDeviceInput(device: device) else {
            onError?("No se pudo acceder a la cámara del iPhone.")
            return
        }

        guard session.canAddInput(input) else {
            onError?("No se pudo inicializar la entrada de cámara.")
            return
        }
        session.addInput(input)

        let output = AVCaptureMetadataOutput()
        guard session.canAddOutput(output) else {
            onError?("No se pudo activar el lector de códigos de barras.")
            return
        }
        session.addOutput(output)
        output.setMetadataObjectsDelegate(self, queue: DispatchQueue.main)
        output.metadataObjectTypes = [.ean13, .ean8, .upce, .code128]

        let preview = AVCaptureVideoPreviewLayer(session: session)
        preview.frame = view.bounds
        preview.videoGravity = .resizeAspectFill
        view.layer.addSublayer(preview)
        self.previewLayer = preview

        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            self?.session.startRunning()
        }
    }

    private func stopSession() {
        if session.isRunning {
            DispatchQueue.global(qos: .userInitiated).async { [weak self] in
                self?.session.stopRunning()
            }
        }
    }

    func metadataOutput(
        _ output: AVCaptureMetadataOutput,
        didOutput metadataObjects: [AVMetadataObject],
        from connection: AVCaptureConnection
    ) {
        guard !didScan,
              let readable = metadataObjects.first as? AVMetadataMachineReadableCodeObject,
              let code = readable.stringValue,
              !code.isEmpty else { return }
        didScan = true
        UINotificationFeedbackGenerator().notificationOccurred(.success)
        stopSession()
        onCodeDetected?(code)
    }
}
#endif
