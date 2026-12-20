#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>
#import <UserNotifications/UserNotifications.h>

@interface AppDelegate : NSObject <NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, UNUserNotificationCenterDelegate>
@property (nonatomic, strong) NSWindow *window;
@property (nonatomic, strong) WKWebView *webView;
@property (nonatomic, strong) NSURL *startURL;
@end

@implementation AppDelegate

- (void)applicationDidFinishLaunching:(NSNotification *)notification {
    self.startURL = [NSURL URLWithString:@"https://creativeflow-studio.vercel.app/"];
    [self setupMainMenu];

    UNUserNotificationCenter *center = [UNUserNotificationCenter currentNotificationCenter];
    center.delegate = self;
    [center requestAuthorizationWithOptions:(UNAuthorizationOptionAlert | UNAuthorizationOptionSound | UNAuthorizationOptionBadge)
                          completionHandler:^(BOOL granted, NSError * _Nullable error) {}];

    WKWebViewConfiguration *config = [[WKWebViewConfiguration alloc] init];
    config.websiteDataStore = [WKWebsiteDataStore defaultDataStore];
    config.preferences.javaScriptCanOpenWindowsAutomatically = YES;
    config.mediaTypesRequiringUserActionForPlayback = WKAudiovisualMediaTypeNone;
    [config.userContentController addScriptMessageHandler:self name:@"dockBadge"];
    [config.userContentController addScriptMessageHandler:self name:@"notify"];
    [config.userContentController addScriptMessageHandler:self name:@"downloadFile"];

    self.webView = [[WKWebView alloc] initWithFrame:NSZeroRect configuration:config];
    self.webView.navigationDelegate = self;
    self.webView.UIDelegate = self;
    self.webView.allowsBackForwardNavigationGestures = YES;
    [self.webView addObserver:self forKeyPath:@"title" options:NSKeyValueObservingOptionNew context:nil];
    self.webView.customUserAgent = @"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15 CreativeFlowDesktop/1.0";

    NSScreen *screen = [NSScreen mainScreen];
    NSRect visible = screen ? screen.visibleFrame : NSMakeRect(0, 0, 1280, 820);
    CGFloat w = MIN(1440, MAX(1100, visible.size.width * 0.9));
    CGFloat h = MIN(920, MAX(720, visible.size.height * 0.9));
    NSRect rect = NSMakeRect(NSMidX(visible) - w / 2.0, NSMidY(visible) - h / 2.0, w, h);

    self.window = [[NSWindow alloc] initWithContentRect:rect
                                              styleMask:(NSWindowStyleMaskTitled |
                                                         NSWindowStyleMaskClosable |
                                                         NSWindowStyleMaskMiniaturizable |
                                                         NSWindowStyleMaskResizable)
                                                backing:NSBackingStoreBuffered
                                                  defer:NO];
    self.window.title = @"CreativeFlow Studio";
    self.window.minSize = NSMakeSize(960, 640);
    self.window.contentView = self.webView;
    [self.window setFrameAutosaveName:@"CreativeFlowStudioMainWindow"];
    [self.window makeKeyAndOrderFront:nil];

    [NSApp activateIgnoringOtherApps:YES];
    [self.webView loadRequest:[NSURLRequest requestWithURL:self.startURL]];
}

- (void)updateDockBadge:(NSInteger)count {
    dispatch_async(dispatch_get_main_queue(), ^{
        NSApp.dockTile.badgeLabel = count > 0 ? [NSString stringWithFormat:@"%ld", (long)count] : nil;
        [NSApp.dockTile display];
    });
}

- (void)observeValueForKeyPath:(NSString *)keyPath
                      ofObject:(id)object
                        change:(NSDictionary<NSKeyValueChangeKey,id> *)change
                       context:(void *)context {
    if (object == self.webView && [keyPath isEqualToString:@"title"]) {
        NSString *t = self.webView.title ?: @"";
        if ([t hasPrefix:@"("]) {
            NSRange close = [t rangeOfString:@")"];
            if (close.location != NSNotFound && close.location > 1) {
                NSInteger n = [[t substringWithRange:NSMakeRange(1, close.location - 1)] integerValue];
                [self updateDockBadge:n];
                return;
            }
        }
        [self updateDockBadge:0];
        return;
    }
    [super observeValueForKeyPath:keyPath ofObject:object change:change context:context];
}

- (void)userContentController:(WKUserContentController *)userContentController
      didReceiveScriptMessage:(WKScriptMessage *)message {
    if ([message.name isEqualToString:@"dockBadge"]) {
        NSInteger count = 0;
        if ([message.body respondsToSelector:@selector(integerValue)]) {
            count = [message.body integerValue];
        }
        [self updateDockBadge:count];
    } else if ([message.name isEqualToString:@"notify"]) {
        NSString *title = @"CreativeFlow Studio";
        NSString *body = @"Ada pembaruan tugas baru.";
        if ([message.body isKindOfClass:[NSDictionary class]]) {
            NSDictionary *dict = (NSDictionary *)message.body;
            if ([dict[@"title"] isKindOfClass:[NSString class]]) title = dict[@"title"];
            if ([dict[@"body"] isKindOfClass:[NSString class]]) body = dict[@"body"];
        }
        UNMutableNotificationContent *content = [[UNMutableNotificationContent alloc] init];
        content.title = title;
        NSArray<NSString *> *lines = [body componentsSeparatedByCharactersInSet:[NSCharacterSet newlineCharacterSet]];
        NSMutableArray<NSString *> *nonEmpty = [NSMutableArray array];
        for (NSString *ln in lines) {
            NSString *trimmed = [ln stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceCharacterSet]];
            if (trimmed.length > 0) [nonEmpty addObject:trimmed];
        }
        if (nonEmpty.count > 1) {
            content.subtitle = nonEmpty[0];
            [nonEmpty removeObjectAtIndex:0];
            content.body = [nonEmpty componentsJoinedByString:@"\n"];
        } else {
            content.body = body;
        }
        content.sound = [UNNotificationSound defaultSound];
        NSString *ident = [[NSUUID UUID] UUIDString];
        UNNotificationRequest *req = [UNNotificationRequest requestWithIdentifier:ident content:content trigger:nil];
        [[UNUserNotificationCenter currentNotificationCenter] addNotificationRequest:req withCompletionHandler:nil];
    } else if ([message.name isEqualToString:@"downloadFile"]) {
        if (![message.body isKindOfClass:[NSDictionary class]]) return;
        NSDictionary *dict = (NSDictionary *)message.body;
        NSString *urlStr = [dict[@"url"] isKindOfClass:[NSString class]] ? dict[@"url"] : @"";
        NSString *rawName = [dict[@"filename"] isKindOfClass:[NSString class]] ? dict[@"filename"] : @"video.mp4";
        NSURL *url = [NSURL URLWithString:urlStr];
        if (!url) return;
        [self downloadURLToDownloadsFolder:url suggestedFilename:rawName];
    }
}

- (void)downloadURLToDownloadsFolder:(NSURL *)url suggestedFilename:(NSString *)suggestedFilename {
    NSString *cleanName = [[suggestedFilename stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]] lastPathComponent];
    if (!cleanName || cleanName.length == 0) cleanName = @"video.mp4";
    if ([cleanName pathExtension].length == 0) cleanName = [cleanName stringByAppendingPathExtension:@"mp4"];

    dispatch_async(dispatch_get_main_queue(), ^{
        UNMutableNotificationContent *startContent = [[UNMutableNotificationContent alloc] init];
        startContent.title = @"Mengunduh Video...";
        startContent.body = [NSString stringWithFormat:@"%@ sedang diunduh ke folder Downloads.", cleanName];
        UNNotificationRequest *startReq = [UNNotificationRequest requestWithIdentifier:[[NSUUID UUID] UUIDString] content:startContent trigger:nil];
        [[UNUserNotificationCenter currentNotificationCenter] addNotificationRequest:startReq withCompletionHandler:nil];
    });

    NSURLSessionDownloadTask *task = [[NSURLSession sharedSession] downloadTaskWithURL:url completionHandler:^(NSURL * _Nullable location, NSURLResponse * _Nullable response, NSError * _Nullable error) {
        if (error || !location) {
            dispatch_async(dispatch_get_main_queue(), ^{
                UNMutableNotificationContent *content = [[UNMutableNotificationContent alloc] init];
                content.title = @"Download Gagal";
                content.body = error ? error.localizedDescription : @"Gagal mengunduh file video.";
                content.sound = [UNNotificationSound defaultSound];
                UNNotificationRequest *req = [UNNotificationRequest requestWithIdentifier:[[NSUUID UUID] UUIDString] content:content trigger:nil];
                [[UNUserNotificationCenter currentNotificationCenter] addNotificationRequest:req withCompletionHandler:nil];
            });
            return;
        }
        NSFileManager *fm = [NSFileManager defaultManager];
        NSURL *downloadsDir = [[fm URLsForDirectory:NSDownloadsDirectory inDomains:NSUserDomainMask] firstObject];
        if (!downloadsDir) return;

        NSString *base = [cleanName stringByDeletingPathExtension];
        NSString *ext = [cleanName pathExtension];
        NSURL *destURL = [downloadsDir URLByAppendingPathComponent:cleanName];
        NSInteger counter = 1;
        while ([fm fileExistsAtPath:destURL.path]) {
            NSString *altName = [NSString stringWithFormat:@"%@-%ld.%@", base, (long)counter, ext];
            destURL = [downloadsDir URLByAppendingPathComponent:altName];
            counter++;
        }
        NSError *moveErr = nil;
        if ([fm moveItemAtURL:location toURL:destURL error:&moveErr]) {
            dispatch_async(dispatch_get_main_queue(), ^{
                [[NSWorkspace sharedWorkspace] activateFileViewerSelectingURLs:@[destURL]];
                UNMutableNotificationContent *content = [[UNMutableNotificationContent alloc] init];
                content.title = @"Download Selesai";
                content.body = [NSString stringWithFormat:@"%@ tersimpan di folder Downloads.", destURL.lastPathComponent];
                content.sound = [UNNotificationSound defaultSound];
                UNNotificationRequest *req = [UNNotificationRequest requestWithIdentifier:[[NSUUID UUID] UUIDString] content:content trigger:nil];
                [[UNUserNotificationCenter currentNotificationCenter] addNotificationRequest:req withCompletionHandler:nil];
            });
        }
    }];
    [task resume];
}

- (void)userNotificationCenter:(UNUserNotificationCenter *)center
       willPresentNotification:(UNNotification *)notification
         withCompletionHandler:(void (^)(UNNotificationPresentationOptions options))completionHandler {
    if (@available(macOS 11.0, *)) {
        completionHandler(UNNotificationPresentationOptionBanner | UNNotificationPresentationOptionSound | UNNotificationPresentationOptionList);
    } else {
        completionHandler(UNNotificationPresentationOptionSound);
    }
}

- (BOOL)applicationShouldTerminateAfterLastWindowClosed:(NSApplication *)sender {
    return YES;
}

- (void)reloadPage:(id)sender {
    [self.webView reload];
}

- (void)goHome:(id)sender {
    [self.webView loadRequest:[NSURLRequest requestWithURL:self.startURL]];
}

- (void)openInBrowser:(id)sender {
    NSURL *target = self.webView.URL ?: self.startURL;
    [[NSWorkspace sharedWorkspace] openURL:target];
}

- (void)showOfflinePageForError:(NSError *)error {
    NSString *desc = error ? error.localizedDescription : @"Periksa koneksi internet Anda.";
    NSString *escaped = [[desc stringByReplacingOccurrencesOfString:@"<" withString:@"&lt;"] stringByReplacingOccurrencesOfString:@">" withString:@"&gt;"];
    NSString *html = [NSString stringWithFormat:
        @"<!doctype html><html><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'>"
        @"<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:-apple-system,sans-serif;"
        @"background:linear-gradient(145deg,#d6e6f5 0%%,#e1ecf5 48%%,#ebe8e1 100%%);color:#0f172a}"
        @".card{max-width:380px;padding:28px;border-radius:20px;background:rgba(255,255,255,0.72);border:1px solid rgba(255,255,255,0.88);"
        @"box-shadow:0 16px 40px rgba(15,23,42,0.10);text-align:center}"
        @"h1{margin:0 0 8px;font-size:18px}p{margin:0 0 18px;font-size:13px;color:#475569;line-height:1.5}"
        @"a{display:inline-block;padding:10px 20px;border-radius:12px;background:#0f172a;color:#fff;text-decoration:none;font-size:13px;font-weight:700}"
        @"</style></head><body><div class='card'><h1>Tidak Dapat Terhubung</h1><p>%@</p>"
        @"<a href='%@'>Coba Lagi</a></div></body></html>",
        escaped, self.startURL.absoluteString];
    [self.webView loadHTMLString:html baseURL:nil];
}

- (void)webView:(WKWebView *)webView
didFailProvisionalNavigation:(WKNavigation *)navigation
      withError:(NSError *)error {
    if (error.code == NSURLErrorCancelled) return;
    [self showOfflinePageForError:error];
}

- (void)webView:(WKWebView *)webView
didFailNavigation:(WKNavigation *)navigation
      withError:(NSError *)error {
    if (error.code == NSURLErrorCancelled) return;
    [self showOfflinePageForError:error];
}

- (WKWebView *)webView:(WKWebView *)webView
createWebViewWithConfiguration:(WKWebViewConfiguration *)configuration
           forNavigationAction:(WKNavigationAction *)navigationAction
                windowFeatures:(WKWindowFeatures *)windowFeatures {
    NSURL *url = navigationAction.request.URL;
    if (url) {
        NSString *host = (url.host ?: @"").lowercaseString;
        if ([host containsString:@"creativeflow-studio.vercel.app"] || [host containsString:@"accounts.google.com"]) {
            [webView loadRequest:[NSURLRequest requestWithURL:url]];
        } else {
            [[NSWorkspace sharedWorkspace] openURL:url];
        }
    }
    return nil;
}

- (void)webView:(WKWebView *)webView
decidePolicyForNavigationAction:(WKNavigationAction *)navigationAction
                decisionHandler:(void (^)(WKNavigationActionPolicy))decisionHandler {
    NSURL *url = navigationAction.request.URL;
    if (url && navigationAction.targetFrame == nil) {
        [[NSWorkspace sharedWorkspace] openURL:url];
        decisionHandler(WKNavigationActionPolicyCancel);
        return;
    }
    decisionHandler(WKNavigationActionPolicyAllow);
}

- (void)webView:(WKWebView *)webView
runJavaScriptAlertPanelWithMessage:(NSString *)message
                  initiatedByFrame:(WKFrameInfo *)frame
                 completionHandler:(void (^)(void))completionHandler {
    NSAlert *alert = [[NSAlert alloc] init];
    alert.messageText = @"CreativeFlow Studio";
    alert.informativeText = message ?: @"";
    [alert addButtonWithTitle:@"OK"];
    [alert runModal];
    completionHandler();
}

- (void)webView:(WKWebView *)webView
runJavaScriptConfirmPanelWithMessage:(NSString *)message
                    initiatedByFrame:(WKFrameInfo *)frame
                   completionHandler:(void (^)(BOOL))completionHandler {
    NSAlert *alert = [[NSAlert alloc] init];
    alert.messageText = @"CreativeFlow Studio";
    alert.informativeText = message ?: @"";
    [alert addButtonWithTitle:@"OK"];
    [alert addButtonWithTitle:@"Batal"];
    NSModalResponse resp = [alert runModal];
    completionHandler(resp == NSAlertFirstButtonReturn);
}

- (void)setupMainMenu {
    NSMenu *mainMenu = [[NSMenu alloc] init];

    NSMenuItem *appMenuItem = [[NSMenuItem alloc] init];
    [mainMenu addItem:appMenuItem];
    NSMenu *appMenu = [[NSMenu alloc] init];
    [appMenu addItemWithTitle:@"About CreativeFlow Studio" action:@selector(orderFrontStandardAboutPanel:) keyEquivalent:@""];
    [appMenu addItem:[NSMenuItem separatorItem]];
    [appMenu addItemWithTitle:@"Hide CreativeFlow Studio" action:@selector(hide:) keyEquivalent:@"h"];
    [appMenu addItem:[NSMenuItem separatorItem]];
    [appMenu addItemWithTitle:@"Quit CreativeFlow Studio" action:@selector(terminate:) keyEquivalent:@"q"];
    appMenuItem.submenu = appMenu;

    NSMenuItem *editMenuItem = [[NSMenuItem alloc] init];
    [mainMenu addItem:editMenuItem];
    NSMenu *editMenu = [[NSMenu alloc] initWithTitle:@"Edit"];
    [editMenu addItemWithTitle:@"Undo" action:NSSelectorFromString(@"undo:") keyEquivalent:@"z"];
    [editMenu addItemWithTitle:@"Redo" action:NSSelectorFromString(@"redo:") keyEquivalent:@"Z"];
    [editMenu addItem:[NSMenuItem separatorItem]];
    [editMenu addItemWithTitle:@"Cut" action:@selector(cut:) keyEquivalent:@"x"];
    [editMenu addItemWithTitle:@"Copy" action:@selector(copy:) keyEquivalent:@"c"];
    [editMenu addItemWithTitle:@"Paste" action:@selector(paste:) keyEquivalent:@"v"];
    [editMenu addItemWithTitle:@"Select All" action:@selector(selectAll:) keyEquivalent:@"a"];
    editMenuItem.submenu = editMenu;

    NSMenuItem *viewMenuItem = [[NSMenuItem alloc] init];
    [mainMenu addItem:viewMenuItem];
    NSMenu *viewMenu = [[NSMenu alloc] initWithTitle:@"View"];
    [viewMenu addItemWithTitle:@"Reload" action:@selector(reloadPage:) keyEquivalent:@"r"];
    [viewMenu addItemWithTitle:@"Home" action:@selector(goHome:) keyEquivalent:@"H"];
    [viewMenu addItemWithTitle:@"Open in Browser" action:@selector(openInBrowser:) keyEquivalent:@"o"];
    [viewMenu addItem:[NSMenuItem separatorItem]];
    [viewMenu addItemWithTitle:@"Toggle Full Screen" action:@selector(toggleFullScreen:) keyEquivalent:@"f"];
    viewMenuItem.submenu = viewMenu;

    NSMenuItem *windowMenuItem = [[NSMenuItem alloc] init];
    [mainMenu addItem:windowMenuItem];
    NSMenu *windowMenu = [[NSMenu alloc] initWithTitle:@"Window"];
    [windowMenu addItemWithTitle:@"Minimize" action:@selector(performMiniaturize:) keyEquivalent:@"m"];
    [windowMenu addItemWithTitle:@"Zoom" action:@selector(performZoom:) keyEquivalent:@""];
    windowMenuItem.submenu = windowMenu;

    [NSApp setMainMenu:mainMenu];
}

@end

int main(int argc, const char * argv[]) {
    @autoreleasepool {
        NSApplication *app = [NSApplication sharedApplication];
        AppDelegate *delegate = [[AppDelegate alloc] init];
        app.delegate = delegate;
        [app setActivationPolicy:NSApplicationActivationPolicyRegular];
        [app run];
    }
    return 0;
}
