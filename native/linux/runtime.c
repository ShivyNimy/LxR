// LXR type 2 AppImage runtime: extract-and-run without FUSE or root privileges.
#define _XOPEN_SOURCE 700
#include <stdlib.h>
#include <ftw.h>
#include <unistd.h>
#include <sys/wait.h>
#include <sys/stat.h>
#include <fcntl.h>
#include <stdio.h>
#include <signal.h>
#include <string.h>
#include <errno.h>
static volatile char meta[]="LXR-ARCHIVE:0000000000000000:0000000000000000:0000000000000000";
static int cleanup(const char *path,const struct stat *s,int type,struct FTW *f){return remove(path);}
static pid_t app;
static void stop(int s){if(app>0)kill(app,s);}
static void die(const char *m){perror(m);exit(1);}
static int result(pid_t pid){int status=0;if(pid<0)die("fork");while(waitpid(pid,&status,0)<0)if(errno!=EINTR)die("waitpid");return WIFEXITED(status)?WEXITSTATUS(status):1;}
int main(int argc,char **argv){
  long fs=atol((char*)meta+12),start=atol((char*)meta+29),bytes=atol((char*)meta+46);
  if(argc>1&&!strcmp(argv[1],"--appimage-offset")){printf("%ld\n",fs);return 0;}
  if(argc>1&&!strcmp(argv[1],"--appimage-version")){puts("LXR AppImage runtime 2 (extract-and-run)");return 0;}
  int extract=argc>1&&!strcmp(argv[1],"--appimage-extract");
  char folder[4096],command[4120],buffer[65536];const char *temp=getenv("TMPDIR");
  if(extract){strcpy(folder,"squashfs-root");if(mkdir(folder,0700))die("squashfs-root");}
  else{snprintf(folder,sizeof folder,"%s/lxr-XXXXXXXX",temp?temp:"/tmp");if(!mkdtemp(folder))die("mkdtemp");}
  int source=open("/proc/self/exe",O_RDONLY|O_CLOEXEC),input[2];
  if(source<0||lseek(source,start,SEEK_SET)<0||pipe(input))die("opening payload");
  pid_t unpack=fork();if(unpack<0)die("fork");
  if(!unpack){close(input[1]);if(dup2(input[0],0)<0)_exit(1);close(input[0]);execlp("tar","tar","-xJf","-","--no-same-owner","-C",folder,(char*)0);_exit(127);}
  close(input[0]);signal(SIGPIPE,SIG_IGN);
  while(bytes>0){ssize_t n=read(source,buffer,bytes>sizeof buffer?sizeof buffer:bytes);if(n<=0)break;ssize_t done=0;
    while(done<n){ssize_t w=write(input[1],buffer+done,n-done);if(w<=0)break;done+=w;}if(done<n)break;bytes-=n;}
  close(source);close(input[1]);int code=result(unpack);
  if(code||bytes){fprintf(stderr,"LXR: extraction failed. Verify the file and install tar and xz.\n");code=1;}
  else if(extract)return 0;
  else{
    snprintf(command,sizeof command,"%s/AppRun",folder);
    if(argc>1&&!strcmp(argv[1],"--appimage-extract-and-run"))argv++;
    argv[0]=command;app=fork();if(!app){signal(SIGPIPE,SIG_DFL);setenv("APPDIR",folder,1);execv(command,argv);perror(command);_exit(127);}
    signal(SIGINT,stop);signal(SIGTERM,stop);code=result(app);
  }
  nftw(folder,cleanup,32,FTW_DEPTH|FTW_PHYS);return code;
}
