// Welcome to Objective-C (Clang + GNUstep Foundation)! Press Run (Ctrl+Enter) to compile and run.
#import <Foundation/Foundation.h>

int main(void) {
    @autoreleasepool {
        NSArray *marks = @[@72, @88, @95, @64, @81];
        NSInteger total = 0, highest = 0;
        for (NSNumber *mark in marks) {
            total += [mark integerValue];
            if ([mark integerValue] > highest) highest = [mark integerValue];
        }
        printf("Total: %ld\n", (long)total);
        printf("Average: %.1f\n", (double)total / [marks count]);

        NSString *summary = [NSString stringWithFormat:@"%lu marks, highest %ld",
                             (unsigned long)[marks count], (long)highest];
        printf("%s\n", [summary UTF8String]);
    }
    return 0;
}
