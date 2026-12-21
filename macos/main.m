#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>
#import <UserNotifications/UserNotifications.h>

static const NSInteger kMacAppVersionCode = 1;

@interface AppDelegate : NSObject <NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, UNUserNotificationCenterDelegate, NSToolbarDelegate>
@property (nonatomic, strong) NSWindow *window;
@property (nonatomic, strong) WKWebView *webView;
@property (nonatomic, strong) NSURL *startURL;
@property (nonatomic, strong) NSButton *backBtn;
@property (nonatomic, strong) NSButton *forwardBtn;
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
    // Gunakan identifier unik agar data persistensi (cookie/session) selalu tersimpan di lokasi yang sama
    config.websiteDataStore = [WKWebsiteDataStore dataStoreForIdentifier:[[NSUUID alloc] initWithUUIDString:@"31481b0a-7067-4632-a9a7-961858882012"]];
    config.preferences.javaScriptCanOpenWindowsAutomatically = YES;
    config.mediaTypesRequiringUserActionForPlayback = WKAudiovisualMediaTypeNone;
    [config.userContentController addScriptMessageHandler:self name:@"dockBadge"];
    [config.userContentController addScriptMessageHandler:self name:@"notify"];
    [config.userContentController addScriptMessageHandler:self name:@"downloadFile"];
    [config.userContentController addScriptMessageHandler:self name:@"navState"];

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
    self.window.titleVisibility = NSWindowTitleHidden;
    self.window.minSize = NSMakeSize(960, 640);
    if (@available(macOS 11.0, *)) {
        self.window.toolbarStyle = NSWindowToolbarStyleUnifiedCompact;
    }
    NSToolbar *toolbar = [[NSToolbar alloc] initWithIdentifier:@"CreativeFlowMainToolbar"];
    toolbar.delegate = self;
    toolbar.displayMode = NSToolbarDisplayModeIconOnly;
    toolbar.showsBaselineSeparator = NO;
    toolbar.allowsUserCustomization = NO;
    self.window.toolbar = toolbar;
    self.window.contentView = self.webView;
    [self.webView addObserver:self forKeyPath:@"canGoBack" options:NSKeyValueObservingOptionNew context:nil];
    [self.webView addObserver:self forKeyPath:@"canGoForward" options:NSKeyValueObservingOptionNew context:nil];
    [self.window setFrameAutosaveName:@"CreativeFlowStudioMainWindow"];
    [self.window makeKeyAndOrderFront:nil];

    [NSApp activateIgnoringOtherApps:YES];
    [self.webView loadRequest:[NSURLRequest requestWithURL:self.startURL]];
    [self checkForMacUpdate];
}

- (void)checkForMacUpdate {
    NSString *urlStr = [NSString stringWithFormat:@"https://creativeflow-studio.vercel.app/app-version.json?t=%.0f",
                        [[NSDate date] timeIntervalSince1970]];
    NSURL *url = [NSURL URLWithString:urlStr];
    if (!url) return;

    NSURLRequest *req = [NSURLRequest requestWithURL:url
                                         cachePolicy:NSURLRequestReloadIgnoringLocalCacheData
                                     timeoutInterval:12.0];
    [[[NSURLSession sharedSession] dataTaskWithRequest:req
                                     completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
        if (error || !data) return;
        NSDictionary *info = [NSJSONSerialization JSONObjectWithData:data options:0 error:nil];
        if (![info isKindOfClass:[NSDictionary class]]) return;

        NSInteger remoteCode = [info[@"macVersionCode"] integerValue];
        NSString *remoteName = [info[@"macVersionName"] isKindOfClass:[NSString class]] ? info[@"macVersionName"] : @"terbaru";
        NSString *dmgUrlStr = [info[@"macDmgUrl"] isKindOfClass:[NSString class]] ? info[@"macDmgUrl"] : @"";
        NSString *notes = [info[@"macNotes"] isKindOfClass:[NSString class]] ? info[@"macNotes"] : @"";

        if (remoteCode > kMacAppVersionCode && dmgUrlStr.length > 0) {
            NSURL *dmgURL = [NSURL URLWithString:dmgUrlStr];
            if (!dmgURL) return;
            dispatch_async(dispatch_get_main_queue(), ^{
                NSAlert *alert = [[NSAlert alloc] init];
                alert.messageText = [NSString stringWithFormat:@"Update CreativeFlow Studio v%@", remoteName];
                alert.informativeText = notes.length > 0
                    ? [NSString stringWithFormat:@"%@\n\nUnduh dan buka installer .dmg sekarang?", notes]
                    : @"Versi baru aplikasi Mac tersedia. Unduh dan buka installer .dmg sekarang?";
                [alert addButtonWithTitle:@"Download & Install"];
                [alert addButtonWithTitle:@"Nanti"];
                if ([alert runModal] == NSAlertFirstButtonReturn) {
                    [self downloadAndOpenMacUpdate:dmgURL];
                }
            });
        }
    }] resume];
}

- (void)downloadAndOpenMacUpdate:(NSURL *)dmgURL {
    NSURLRequest *req = [NSURLRequest requestWithURL:dmgURL
                                         cachePolicy:NSURLRequestReloadIgnoringLocalCacheData
                                     timeoutInterval:60.0];
    [[[NSURLSession sharedSession] downloadTaskWithRequest:req
                                         completionHandler:^(NSURL *location, NSURLResponse *response, NSError *error) {
        if (error || !location) return;
        NSFileManager *fm = [NSFileManager defaultManager];
        NSURL *downloadsDir = [[fm URLsForDirectory:NSDownloadsDirectory inDomains:NSUserDomainMask] firstObject];
        NSURL *destURL = [downloadsDir URLByAppendingPathComponent:@"CreativeFlow-Studio-Mac.dmg"];
        [fm removeItemAtURL:destURL error:nil];
        NSError *moveErr = nil;
        [fm moveItemAtURL:location toURL:destURL error:&moveErr];
        if (!moveErr) {
            dispatch_async(dispatch_get_main_queue(), ^{
                [[NSWorkspace sharedWorkspace] openURL:destURL];
            });
        }
    }] resume];
}

- (void)updateDockBadge:(NSInteger)count {
    dispatch_async(dispatch_get_main_queue(), ^{
        NSApp.dockTile.badgeLabel = count > 0 ? [NSString stringWithFormat:@"%ld", (long)count] : nil;
        [NSApp.dockTile display];
    });
}

- (NSButton *)makeNavButtonWithSymbol:(NSString *)symbolName tooltip:(NSString *)tooltip action:(SEL)action {
    NSButton *btn = [[NSButton alloc] initWithFrame:NSMakeRect(0, 0, 28, 24)];
    btn.bezelStyle = NSBezelStyleTexturedRounded;
    btn.bordered = NO;
    btn.buttonType = NSButtonTypeMomentaryPushIn;
    btn.imagePosition = NSImageOnly;
    btn.toolTip = tooltip;
    btn.target = self;
    btn.action = action;
    if (@available(macOS 11.0, *)) {
        NSImageSymbolConfiguration *cfg = [NSImageSymbolConfiguration configurationWithPointSize:13 weight:NSFontWeightMedium];
        NSImage *img = [NSImage imageWithSystemSymbolName:symbolName accessibilityDescription:tooltip];
        btn.image = [img imageWithSymbolConfiguration:cfg];
    }
    btn.contentTintColor = [NSColor secondaryLabelColor];
    return btn;
}

- (void)updateNavButtonStates {
    dispatch_async(dispatch_get_main_queue(), ^{
        if (self.backBtn) self.backBtn.enabled = self.webView.canGoBack;
        if (self.forwardBtn) self.forwardBtn.enabled = self.webView.canGoForward;
    });
}

- (void)goBackPage:(id)sender {
    [self.webView evaluateJavaScript:@"window.__cfNav ? window.__cfNav.back() : false" completionHandler:^(id result, NSError *error) {
        if (error || ![result boolValue]) {
            if (self.webView.canGoBack) [self.webView goBack];
        }
    }];
}

- (void)goForwardPage:(id)sender {
    [self.webView evaluateJavaScript:@"window.__cfNav ? window.__cfNav.forward() : false" completionHandler:^(id result, NSError *error) {
        if (error || ![result boolValue]) {
            if (self.webView.canGoForward) [self.webView goForward];
        }
    }];
}

- (NSArray<NSToolbarItemIdentifier> *)toolbarAllowedItemIdentifiers:(NSToolbar *)toolbar {
    return @[@"cf.spacer", @"cf.navgroup", NSToolbarFlexibleSpaceItemIdentifier, @"cf.title"];
}

- (NSArray<NSToolbarItemIdentifier> *)toolbarDefaultItemIdentifiers:(NSToolbar *)toolbar {
    return @[@"cf.spacer", @"cf.navgroup", NSToolbarFlexibleSpaceItemIdentifier, @"cf.title"];
}

- (NSToolbarItem *)toolbar:(NSToolbar *)toolbar
     itemForItemIdentifier:(NSToolbarItemIdentifier)itemIdentifier
 willBeInsertedIntoToolbar:(BOOL)flag {
    if ([itemIdentifier isEqualToString:@"cf.spacer"]) {
        NSToolbarItem *spacer = [[NSToolbarItem alloc] initWithItemIdentifier:itemIdentifier];
        NSView *gap = [[NSView alloc] initWithFrame:NSMakeRect(0, 0, 22, 1)];
        spacer.view = gap;
        return spacer;
    }
    if ([itemIdentifier isEqualToString:@"cf.title"]) {
        NSToolbarItem *item = [[NSToolbarItem alloc] initWithItemIdentifier:itemIdentifier];
        NSTextField *label = [NSTextField labelWithString:@"CreativeFlow Studio"];
        label.font = [NSFont systemFontOfSize:13 weight:NSFontWeightMedium];
        label.textColor = [NSColor labelColor];
        label.alignment = NSTextAlignmentRight;
        label.lineBreakMode = NSLineBreakByTruncatingTail;
        NSView *wrap = [[NSView alloc] initWithFrame:NSMakeRect(0, 0, 152, 24)];
        label.frame = NSMakeRect(0, 3, 144, 18);
        [wrap addSubview:label];
        item.view = wrap;
        return item;
    }
    if ([itemIdentifier isEqualToString:@"cf.navgroup"]) {
        NSToolbarItem *item = [[NSToolbarItem alloc] initWithItemIdentifier:itemIdentifier];
        NSStackView *stack = [[NSStackView alloc] initWithFrame:NSMakeRect(0, 0, 128, 26)];
        stack.orientation = NSUserInterfaceLayoutOrientationHorizontal;
        stack.spacing = 4.0;
        stack.alignment = NSLayoutAttributeCenterY;

        self.backBtn = [self makeNavButtonWithSymbol:@"arrow.left" tooltip:@"Kembali" action:@selector(goBackPage:)];
        self.forwardBtn = [self makeNavButtonWithSymbol:@"arrow.right" tooltip:@"Maju" action:@selector(goForwardPage:)];
        NSButton *reloadBtn = [self makeNavButtonWithSymbol:@"arrow.clockwise" tooltip:@"Muat Ulang (⌘R)" action:@selector(reloadPage:)];
        NSButton *homeBtn = [self makeNavButtonWithSymbol:@"house" tooltip:@"Beranda (⇧⌘H)" action:@selector(goHome:)];

        self.backBtn.enabled = NO;
        self.forwardBtn.enabled = NO;

        [stack addArrangedSubview:homeBtn];
        [stack addArrangedSubview:self.backBtn];
        [stack addArrangedSubview:self.forwardBtn];
        [stack addArrangedSubview:reloadBtn];

        item.view = stack;
        return item;
    }
    return nil;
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
    if (object == self.webView && ([keyPath isEqualToString:@"canGoBack"] || [keyPath isEqualToString:@"canGoForward"])) {
        [self updateNavButtonStates];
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
    } else if ([message.name isEqualToString:@"navState"]) {
        if ([message.body isKindOfClass:[NSDictionary class]]) {
            NSDictionary *dict = (NSDictionary *)message.body;
            BOOL canBack = [dict[@"canBack"] boolValue];
            BOOL canForward = [dict[@"canForward"] boolValue];
            dispatch_async(dispatch_get_main_queue(), ^{
                if (self.backBtn) self.backBtn.enabled = canBack;
                if (self.forwardBtn) self.forwardBtn.enabled = canForward;
            });
        }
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
    [self.webView evaluateJavaScript:@"if (window.__cfNav) { window.__cfNav.home(); true; } else { false; }" completionHandler:^(id result, NSError *error) {
        if (error || ![result boolValue]) {
            [self.webView loadRequest:[NSURLRequest requestWithURL:self.startURL]];
        }
    }];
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
