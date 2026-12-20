import Capacitor
import Foundation

private func albumURL(_ url: URL) -> Bool {
    guard let parts = URLComponents(url: url, resolvingAgainstBaseURL: false),
          parts.scheme?.lowercased() == "https", parts.user == nil, parts.password == nil,
          parts.port == nil || parts.port == 443 else { return false }
    let path = parts.percentEncodedPath
    switch parts.host?.lowercased() {
    case "photos.app.goo.gl":
        return path.range(of: #"^/[a-zA-Z0-9_-]+/?$"#, options: .regularExpression) != nil
    case "photos.google.com":
        return path.range(of: #"^/(?:u/[0-9]+/)?share/[a-zA-Z0-9_-]+/?$"#, options: .regularExpression) != nil
    default:
        return false
    }
}

private final class AlbumRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        guard task.originalRequest?.httpMethod == "GET", let url = request.url, albumURL(url) else {
            completionHandler(nil)
            return
        }
        completionHandler(request)
    }
}

private func clipURL(_ url: URL, redirect: Bool = false) -> Bool {
    guard let parts = URLComponents(url: url, resolvingAgainstBaseURL: false),
          parts.scheme == "https", parts.user == nil, parts.password == nil,
          parts.port == nil || parts.port == 443, let host = parts.host?.lowercased() else { return false }
    if redirect && host == "video-downloads.googleusercontent.com" { return true }
    return host.range(of: #"^lh[0-9]+\.googleusercontent\.com$"#, options: .regularExpression) != nil
        && (redirect || (parts.query == nil && parts.fragment == nil && parts.path.count > 1))
}

// Google serves the MOV as a whole attachment, even when WebKit requests a byte range.
// Each session has its own serial delegate queue and one download. Keep the local file
// only for the lifetime of the active player so Capacitor can serve WebKit's ranges.
private final class ClipDownload: NSObject, URLSessionDownloadDelegate, @unchecked Sendable {
    private let limit: Int64 = 16 * 1024 * 1024
    private let call: CAPPluginCall
    private let directory: URL
    private var file: URL?

    init(call: CAPPluginCall, directory: URL) {
        self.call = call
        self.directory = directory
    }

    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        guard let url = request.url, clipURL(url, redirect: true) else {
            completionHandler(nil)
            return
        }
        completionHandler(request)
    }

    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask,
                    didWriteData bytesWritten: Int64, totalBytesWritten: Int64,
                    totalBytesExpectedToWrite: Int64) {
        if totalBytesWritten > limit || totalBytesExpectedToWrite > limit { downloadTask.cancel() }
    }

    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask,
                    didFinishDownloadingTo location: URL) {
        guard let response = downloadTask.response as? HTTPURLResponse, response.statusCode == 200,
              let type = response.mimeType, type == "video/quicktime" || type == "video/mp4",
              let size = try? location.resourceValues(forKeys: [.fileSizeKey]).fileSize,
              size > 0, size <= limit else { return }
        do {
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            let destination = directory.appendingPathComponent(type == "video/mp4" ? "clip.mp4" : "clip.mov")
            try FileManager.default.moveItem(at: location, to: destination)
            file = destination
        } catch {
            // didCompleteWithError handles cleanup and settles the bridge call exactly once.
        }
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        session.finishTasksAndInvalidate()
        guard error == nil, let file else {
            try? FileManager.default.removeItem(at: directory)
            call.reject("Couldn’t load this Live Photo.")
            return
        }
        call.resolve(["id": directory.lastPathComponent, "path": file.absoluteString])
    }
}

// Google prefixes JSON with an anti-XSSI line. CapacitorHttp tries to decode the prefixed
// response as JSON even when asked for text, so the album parser needs the unmodified bytes.
@objc(GooglePhotosPlugin)
final class GooglePhotosPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "GooglePhotosPlugin"
    let jsName = "GooglePhotos"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "prepareClip", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "releaseClip", returnType: CAPPluginReturnPromise)
    ]

    private let clips: URL = {
        let root = FileManager.default.temporaryDirectory.appendingPathComponent("TogetherClips", isDirectory: true)
        try? FileManager.default.removeItem(at: root) // Also clear any interrupted playback on relaunch.
        return root
    }()

    private let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        config.httpCookieStorage = nil
        config.urlCache = nil
        config.timeoutIntervalForRequest = 25
        config.timeoutIntervalForResource = 45
        return URLSession(configuration: config, delegate: AlbumRedirects(), delegateQueue: nil)
    }()

    deinit { session.invalidateAndCancel() }

    @objc func prepareClip(_ call: CAPPluginCall) {
        guard let raw = call.getString("url"), let url = URL(string: raw + "=dv"), clipURL(url) else {
            call.reject("Invalid Live Photo URL.")
            return
        }
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        config.httpCookieStorage = nil
        config.urlCache = nil
        config.timeoutIntervalForRequest = 10
        config.timeoutIntervalForResource = 25
        let directory = clips.appendingPathComponent(UUID().uuidString, isDirectory: true)
        let delegate = ClipDownload(call: call, directory: directory)
        let download = URLSession(configuration: config, delegate: delegate, delegateQueue: nil)
        download.downloadTask(with: url).resume()
    }

    @objc func releaseClip(_ call: CAPPluginCall) {
        guard let raw = call.getString("id"), let id = UUID(uuidString: raw) else {
            call.reject("Invalid Live Photo identifier.")
            return
        }
        try? FileManager.default.removeItem(at: clips.appendingPathComponent(id.uuidString))
        call.resolve()
    }

    @objc func request(_ call: CAPPluginCall) {
        guard let raw = call.getString("url"), let url = URL(string: raw) else {
            call.reject("Invalid Google Photos URL.")
            return
        }
        var request = URLRequest(url: url)
        if let body = call.getString("body") {
            let endpoint = "https://photos.google.com/_/PhotosUi/data/batchexecute?rpcids="
            guard raw == endpoint + "snAcKc" || raw == endpoint + "fDcn4b" else {
                call.reject("Unsupported Google Photos request.")
                return
            }
            request.httpMethod = "POST"
            request.httpBody = Data(body.utf8)
            request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        } else if !albumURL(url) {
            call.reject("Invalid Google Photos album link.")
            return
        }
        session.dataTask(with: request) { data, response, error in
            guard error == nil, let http = response as? HTTPURLResponse, http.statusCode == 200,
                  let data, let text = String(data: data, encoding: .utf8) else {
                call.reject("Couldn’t read the Google Photos album.")
                return
            }
            call.resolve(["data": text])
        }.resume()
    }
}
