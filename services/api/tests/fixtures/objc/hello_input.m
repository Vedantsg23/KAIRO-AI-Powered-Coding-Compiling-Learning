#import <Foundation/Foundation.h>

int main(void) {
    @autoreleasepool {
        char buffer[100];
        if (fgets(buffer, sizeof buffer, stdin) == NULL) return 1;
        NSString *name = [[NSString stringWithUTF8String:buffer]
            stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
        printf("%s\n", [[NSString stringWithFormat:@"Hello, %@!", name] UTF8String]);
    }
    return 0;
}
