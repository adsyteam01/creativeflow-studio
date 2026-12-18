#import <Cocoa/Cocoa.h>

int main(int argc, const char * argv[]) {
    @autoreleasepool {
        if (argc < 3) {
            fprintf(stderr, "Usage: make_icon <input_logo> <output_png>\n");
            return 1;
        }
        NSString *inputPath = [NSString stringWithUTF8String:argv[1]];
        NSString *outputPath = [NSString stringWithUTF8String:argv[2]];

        NSImage *logo = [[NSImage alloc] initWithContentsOfFile:inputPath];
        if (!logo) {
            fprintf(stderr, "Failed to load logo: %s\n", argv[1]);
            return 1;
        }

        const CGFloat canvasSize = 1024.0;
        NSBitmapImageRep *rep = [[NSBitmapImageRep alloc]
            initWithBitmapDataPlanes:NULL
                          pixelsWide:(NSInteger)canvasSize
                          pixelsHigh:(NSInteger)canvasSize
                       bitsPerSample:8
                     samplesPerPixel:4
                            hasAlpha:YES
                            isPlanar:NO
                      colorSpaceName:NSCalibratedRGBColorSpace
                         bytesPerRow:0
                        bitsPerPixel:0];
        rep.size = NSMakeSize(canvasSize, canvasSize);

        [NSGraphicsContext saveGraphicsState];
        NSGraphicsContext *ctx = [NSGraphicsContext graphicsContextWithBitmapImageRep:rep];
        [NSGraphicsContext setCurrentContext:ctx];
        ctx.imageInterpolation = NSImageInterpolationHigh;

        // Clear transparent background
        [[NSColor clearColor] setFill];
        NSRectFill(NSMakeRect(0, 0, canvasSize, canvasSize));

        // macOS Big Sur+ icon grid: ~824x824 centered inside 1024x1024 with ~185px corner radius
        CGFloat inset = 100.0;
        NSRect iconRect = NSMakeRect(inset, inset, canvasSize - inset * 2.0, canvasSize - inset * 2.0);
        CGFloat radius = 185.0;
        NSBezierPath *squircle = [NSBezierPath bezierPathWithRoundedRect:iconRect xRadius:radius yRadius:radius];

        // Drop shadow for raised macOS look
        [NSGraphicsContext saveGraphicsState];
        NSShadow *shadow = [[NSShadow alloc] init];
        shadow.shadowOffset = NSMakeSize(0, -18);
        shadow.shadowBlurRadius = 36.0;
        shadow.shadowColor = [NSColor colorWithCalibratedWhite:0.0 alpha:0.32];
        [shadow set];
        [[NSColor whiteColor] setFill];
        [squircle fill];
        [NSGraphicsContext restoreGraphicsState];

        // Clip inside squircle for background gradient, logo, and inner highlight
        [NSGraphicsContext saveGraphicsState];
        [squircle addClip];

        NSGradient *bgGrad = [[NSGradient alloc]
            initWithStartingColor:[NSColor colorWithCalibratedRed:0.96 green:0.98 blue:1.0 alpha:1.0]
                      endingColor:[NSColor colorWithCalibratedRed:1.0 green:1.0 blue:1.0 alpha:1.0]];
        [bgGrad drawInRect:iconRect angle:90.0];

        // Draw Logo_3.jpeg centered with clean padding inside the squircle
        CGFloat logoPad = 42.0;
        NSRect logoRect = NSInsetRect(iconRect, logoPad, logoPad);
        [logo drawInRect:logoRect
                fromRect:NSZeroRect
               operation:NSCompositingOperationSourceOver
                fraction:1.0];

        // Subtle inner rim highlight (gives 3D raised glass feel)
        [squircle setLineWidth:4.0];
        [[NSColor colorWithCalibratedWhite:1.0 alpha:0.7] setStroke];
        [squircle stroke];

        NSBezierPath *outerRim = [NSBezierPath bezierPathWithRoundedRect:NSInsetRect(iconRect, 1.0, 1.0)
                                                                  xRadius:radius - 1.0
                                                                  yRadius:radius - 1.0];
        [outerRim setLineWidth:2.0];
        [[NSColor colorWithCalibratedRed:0.82 green:0.87 blue:0.93 alpha:0.7] setStroke];
        [outerRim stroke];

        [NSGraphicsContext restoreGraphicsState];
        [NSGraphicsContext restoreGraphicsState];

        NSData *pngData = [rep representationUsingType:NSBitmapImageFileTypePNG properties:@{}];
        if (!pngData) {
            fprintf(stderr, "Failed to encode PNG\n");
            return 1;
        }
        if ([outputPath.lowercaseString hasSuffix:@".icns"]) {
            // Wrap 1024x1024 RGBA PNG in a valid macOS .icns container ('ic10' chunk)
            uint32_t chunkLen = CFSwapInt32HostToBig((uint32_t)(8 + pngData.length));
            uint32_t totalLen = CFSwapInt32HostToBig((uint32_t)(8 + 8 + pngData.length));
            NSMutableData *icns = [NSMutableData dataWithCapacity:(16 + pngData.length)];
            [icns appendBytes:"icns" length:4];
            [icns appendBytes:&totalLen length:4];
            [icns appendBytes:"ic10" length:4];
            [icns appendBytes:&chunkLen length:4];
            [icns appendData:pngData];
            if (![icns writeToFile:outputPath atomically:YES]) {
                fprintf(stderr, "Failed to write ICNS: %s\n", argv[2]);
                return 1;
            }
        } else {
            if (![pngData writeToFile:outputPath atomically:YES]) {
                fprintf(stderr, "Failed to write PNG: %s\n", argv[2]);
                return 1;
            }
        }
    }
    return 0;
}
