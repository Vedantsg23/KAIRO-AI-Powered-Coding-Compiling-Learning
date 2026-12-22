#import <Foundation/Foundation.h>

int main(void) {
    @autoreleasepool {
        NSArray *values = @[@1, @2, @3];
        printf("start\n");
        NSLog(@"%@", [values objectAtIndex:5]);
    }
    return 0;
}
