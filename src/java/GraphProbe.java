import com.sun.source.tree.*;
import com.sun.source.util.*;
import javax.lang.model.element.*;
import javax.tools.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;

class GraphProbe {
 static void emit(String... fields) {
  StringJoiner out=new StringJoiner("\t");
  for(String f:fields)out.add(Base64.getEncoder().encodeToString(f.getBytes(StandardCharsets.UTF_8)));
  System.out.println(out);
 }
 record Definition(String id,String file,String kind,String symbol,String parent,long start,long end,Element element){}
 static class Scan extends TreePathScanner<Void,String>{
  final CompilationUnitTree unit; final Trees trees; final String file;
  final Map<Tree,Definition> definitions;final Map<Element,Definition> byElement;final List<Definition> all;
  final Set<String> semanticErrors;
  final boolean collect;
  Scan(CompilationUnitTree u,Trees t,String f,Map<Tree,Definition> defs,Map<Element,Definition> elems,List<Definition> all,Set<String> err,boolean collect){this.unit=u;trees=t;file=f;definitions=defs;byElement=elems;this.all=all;semanticErrors=err;this.collect=collect;}
  long start(Tree t){return trees.getSourcePositions().getStartPosition(unit,t);}
  long end(Tree t){return trees.getSourcePositions().getEndPosition(unit,t);}
  boolean actual(Tree t){return start(t)>=0&&end(t)>start(t);}
  long line(long p){return unit.getLineMap().getLineNumber(p);}
  Element element(){try{return trees.getElement(getCurrentPath());}catch(RuntimeException e){return null;}}
  String def(Tree t,String parent,String kind,String symbol,Element el){
   if(!actual(t))return parent;
   // Compiler-generated / local anonymous names are not interpreted as stable qualified declarations.
   if(symbol.isEmpty())symbol=kind+"@"+line(start(t))+":"+unit.getLineMap().getColumnNumber(start(t));
   Definition d=new Definition("d"+(all.size()+1),file,kind,symbol,parent,line(start(t)),line(end(t)-1),el);
   all.add(d);definitions.put(t,d);if(el!=null)byElement.put(el,d);return d.id();
  }
  @Override public Void visitClass(ClassTree t,String parent){
   String next=parent;
   if(collect){Element e=element();String sym=e instanceof TypeElement te?te.getQualifiedName().toString():t.getSimpleName().toString();next=def(t,parent,"class",sym,e);}
   else if(definitions.containsKey(t))next=definitions.get(t).id();
   return super.visitClass(t,next);
  }
  @Override public Void visitMethod(MethodTree t,String parent){
   String next=parent;
   if(collect){Element e=element();String sym=t.getName().toString();if(e instanceof ExecutableElement ee){
     Element enclosing=ee.getEnclosingElement();String owner=enclosing instanceof TypeElement te?te.getQualifiedName().toString():"";
     if(owner.isEmpty())owner=parent;
     StringJoiner params=new StringJoiner(",");for(VariableElement p:ee.getParameters())params.add(p.asType().toString());
     sym=owner+"#"+ee.getSimpleName()+"("+params+")";
    }else sym=parent+"#"+sym+"@"+line(start(t));
    next=def(t,parent,"function",sym,e);}
   else if(definitions.containsKey(t))next=definitions.get(t).id();
   return super.visitMethod(t,next);
  }
  @Override public Void visitLambdaExpression(LambdaExpressionTree t,String parent){
   String next=parent;if(collect)next=def(t,parent,"function","(lambda)@"+line(start(t))+":"+unit.getLineMap().getColumnNumber(start(t)),null);else if(definitions.containsKey(t))next=definitions.get(t).id();
   return super.visitLambdaExpression(t,next);
  }
  void call(Tree t,String parent,String name,boolean constructor,boolean directSuper){
   if(collect||!actual(t))return;
   Element e=element();Definition target=byElement.get(e);
   String kind="unresolved-call",targetId="";
   if(target!=null&&!semanticErrors.contains(file)&&!semanticErrors.contains(target.file())&&e instanceof ExecutableElement ee){
    Set<Modifier> mods=ee.getModifiers();boolean exact=mods.contains(Modifier.STATIC)||mods.contains(Modifier.PRIVATE)||mods.contains(Modifier.FINAL)||ee.getEnclosingElement().getModifiers().contains(Modifier.FINAL)||directSuper;
    kind=constructor||ee.getKind()==ElementKind.CONSTRUCTOR?"construct":exact?"call":"dispatch-call";targetId=target.id();
   }
   emit("C",file,parent,targetId,kind,name,Long.toString(line(start(t))),Long.toString(line(end(t)-1)));
  }
  @Override public Void visitMethodInvocation(MethodInvocationTree t,String parent){
   ExpressionTree s=t.getMethodSelect();String name=s instanceof MemberSelectTree ms?ms.getIdentifier().toString():s instanceof IdentifierTree it?it.getName().toString():"(invocation)";
   boolean directSuper=s instanceof MemberSelectTree ms&&ms.getExpression() instanceof IdentifierTree it&&it.getName().contentEquals("super");
   call(t,parent,name,name.equals("this")||name.equals("super"),directSuper);return super.visitMethodInvocation(t,parent);
  }
  @Override public Void visitNewClass(NewClassTree t,String parent){call(t,parent,"new",true,false);return super.visitNewClass(t,parent);}
 }
 public static void main(String[] args)throws Exception{
  Path root=Path.of(args[0]).toRealPath(),empty=root.resolve("empty");
  List<String> names=Files.readAllLines(root.resolve("manifest.txt"),StandardCharsets.UTF_8);
  JavaCompiler compiler=ToolProvider.getSystemJavaCompiler();if(compiler==null)throw new IllegalStateException("JDK compiler required");
  DiagnosticCollector<JavaFileObject> ds=new DiagnosticCollector<>();
  Map<Path,String> byUri=new HashMap<>();List<Path> files=new ArrayList<>();
  for(String name:names){Path p=root.resolve("sources").resolve(name).normalize();if(!p.startsWith(root.resolve("sources")))throw new IllegalArgumentException();files.add(p);byUri.put(p.toAbsolutePath().normalize(),name);}
  try(StandardJavaFileManager fm=compiler.getStandardFileManager(ds,Locale.ROOT,StandardCharsets.UTF_8)){
   JavacTask task=(JavacTask)compiler.getTask(new StringWriter(),fm,ds,List.of("-proc:none","-implicit:none","-classpath",empty.toString(),"-sourcepath",empty.toString(),"-encoding","UTF-8"),null,fm.getJavaFileObjectsFromPaths(files));
   List<CompilationUnitTree> units=new ArrayList<>();task.parse().forEach(units::add);
   Set<String> parseErrors=new HashSet<>(),semanticErrors=new HashSet<>();boolean globalError=false;
   for(Diagnostic<? extends JavaFileObject> d:ds.getDiagnostics())if(d.getKind()==Diagnostic.Kind.ERROR){String name=d.getSource()==null?null:byUri.get(Path.of(d.getSource().toUri()).toAbsolutePath().normalize());if(name==null)globalError=true;else parseErrors.add(name);}
   int parseCount=ds.getDiagnostics().size();
   // No generate(), no annotation processors, no build tool, no project execution.
   try{task.analyze();}catch(RuntimeException ex){globalError=true;}
   for(int i=0;i<ds.getDiagnostics().size();i++){var d=ds.getDiagnostics().get(i);if(d.getKind()!=Diagnostic.Kind.ERROR)continue;String f=d.getSource()==null?null:byUri.get(Path.of(d.getSource().toUri()).toAbsolutePath().normalize());if(f==null)globalError=true;else semanticErrors.add(f);emit("D",f==null?"":f,i<parseCount?"JAVA_PARSE_ERROR":"JAVA_ATTRIBUTION_ERROR",Long.toString(d.getLineNumber()),d.getCode());}
   if(globalError)semanticErrors.addAll(names);
   Trees trees=Trees.instance(task);Map<Tree,Definition> definitions=new IdentityHashMap<>();Map<Element,Definition> elements=new HashMap<>();List<Definition> all=new ArrayList<>();
   for(var u:units){String f=byUri.get(Path.of(u.getSourceFile().toUri()).toAbsolutePath().normalize());if(f==null||parseErrors.contains(f))continue;emit("F",f);new Scan(u,trees,f,definitions,elements,all,semanticErrors,true).scan(u,"");}
   for(var d:all)emit("N",d.id(),d.file(),d.kind(),d.symbol(),d.parent(),Long.toString(d.start()),Long.toString(d.end()));
   for(var u:units){String f=byUri.get(Path.of(u.getSourceFile().toUri()).toAbsolutePath().normalize());if(f==null||parseErrors.contains(f))continue;new Scan(u,trees,f,definitions,elements,all,semanticErrors,false).scan(u,"");}
   if(globalError)emit("D","","JAVA_GLOBAL_ERROR","0","compiler attribution incomplete");
  }
 }
}
