#import <Foundation/Foundation.h>

int main(void) {
    @autoreleasepool {
        NSString *greeting = @"Hello"
        printf("%s\n", [greeting UTF8String]);
    }
    return 0;
}
