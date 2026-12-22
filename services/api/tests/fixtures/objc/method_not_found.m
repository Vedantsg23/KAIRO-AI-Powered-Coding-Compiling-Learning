#import <Foundation/Foundation.h>

int main(void) {
    @autoreleasepool {
        NSString *name = @"Asha";
        printf("%s\n", [[name uppercaseStrin] UTF8String]);
    }
    return 0;
}
